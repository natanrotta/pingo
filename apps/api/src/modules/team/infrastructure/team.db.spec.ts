import { PLATFORM_FEATURES } from "@pingo/shared-types";
import { randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import { noTestDatabase } from "@test/database";
import { PrismaSessionStore } from "@modules/auth/infrastructure/repository/prisma-session-store";
import { PrismaUserRepository } from "@modules/user/infrastructure/repository/prisma-user-repository";
import { TeamRepository } from "./team-repository";
describe.skipIf(noTestDatabase)("team isolation", () => {
  const team = new TeamRepository(),
    sessions = new PrismaSessionStore(),
    users = new PrismaUserRepository();
  const accountIds: string[] = [];
  async function signup(
    invitation?: string,
    email = randomUUID() + "@example.com",
  ) {
    const { user } = await users.signUpTransaction({
      invitation,
      name: "spec",
      email,
      emailVerified: true,
      status: "ACTIVE",
      tokenExpiresAt: new Date(),
      refreshTokenExpiresAt: new Date(Date.now() + 60000),
      refreshTokenHash: randomUUID(),
    });
    accountIds.push(user.accountId);
    return user;
  }
  afterEach(async () => {
    await prisma.account.deleteMany({
      where: { id: { in: accountIds.splice(0) } },
    });
  });
  it("keeps database feature keys aligned with the public catalog", async () => {
    const catalog = await prisma.feature.findMany();
    expect(catalog.map(({ key }) => key).sort()).toEqual(
      [...PLATFORM_FEATURES].sort(),
    );
  });
  it("creates only a pending identity for a new invitee", async () => {
    const owner = await signup(),
      token = randomUUID(),
      email = randomUUID() + "@example.com";
    await team.invite(
      { accountId: owner.accountId, userId: owner.id },
      { email, features: ["INBOX"], role: "USER" },
      token,
    );
    const user = await signup(token, email);
    expect(user.accountId).toBe(owner.accountId);
    expect(
      await prisma.account_membership.count({ where: { user_id: user.id } }),
    ).toBe(0);
    await team.accept(user.id, token);
    expect(
      await prisma.account_membership.count({ where: { user_id: user.id } }),
    ).toBe(1);
  });
  it("prevents cross-account redemption, races and stale permissions", async () => {
    const owner = await signup(),
      user = await signup(),
      token = randomUUID();
    const actor = { userId: owner.id, accountId: owner.accountId };
    await team.invite(
      actor,
      { email: user.email, features: ["CONTACTS"], role: "USER" },
      token,
    );
    await expect(team.accept(owner.id, token)).rejects.toThrow();
    const claims = await Promise.allSettled([
      team.accept(user.id, token),
      team.accept(user.id, token),
    ]);
    expect(claims.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(team.list({ ...actor, userId: user.id })).rejects.toThrow();
    const id = randomUUID(),
      hash = randomUUID(),
      expiry = new Date(Date.now() + 90000);
    await users.setTokenData(user.id, {
      sessionId: id,
      tokenVersion: 0,
      tokenExpiresAt: expiry,
      refreshTokenHash: hash,
      refreshTokenExpiresAt: expiry,
    });
    const read = () => sessions.read(id, user.id, 0);
    expect((await read())?.accounts).toHaveLength(2);
    expect((await read())?.active).toBeUndefined();
    expect(await sessions.select(id, user.id, randomUUID())).toBe(false);
    expect(await sessions.select(id, user.id, actor.accountId)).toBe(true);
    expect((await read())?.active?.features).toEqual(["CONTACTS"]);
    const rotated = await Promise.all([
      sessions.rotate(hash, randomUUID(), expiry),
      sessions.rotate(hash, randomUUID(), expiry),
    ]);
    expect(rotated.filter(Boolean)).toHaveLength(1);
    await prisma.account_feature.delete({
      where: {
        account_id_key: { account_id: actor.accountId, key: "CONTACTS" },
      },
    });
    expect((await read())?.active?.features).toEqual([]);
    const member = await prisma.account_membership.findUniqueOrThrow({
      where: {
        account_id_user_id: { account_id: actor.accountId, user_id: user.id },
      },
    });
    await team.change(actor, member.id, "REMOVE", "USER", []);
    expect((await read())?.active).toBeUndefined();
  });

  it("requires transfer before closing a shared account and keeps its new owner active", async () => {
    const owner = await signup(),
      member = await signup(),
      token = randomUUID();
    const actor = { userId: owner.id, accountId: owner.accountId };
    await team.invite(
      actor,
      { email: member.email, role: "USER", features: ["CONTACTS"] },
      token,
    );
    await team.accept(member.id, token);
    await expect(users.softDelete(owner.id)).rejects.toThrow(
      "Transfer ownership",
    );
    const seat = await prisma.account_membership.findFirstOrThrow({
      where: { account_id: owner.accountId, user_id: member.id },
    });
    await team.change(actor, seat.id, "TRANSFER", "ADMIN", []);
    await users.softDelete(owner.id);
    const list = await team.list({ ...actor, userId: member.id });
    expect(list.members).toMatchObject([
      { id: seat.id, is_owner: true, role: "ADMIN" },
    ]);
    await users.softDelete(member.id);
    expect(
      await prisma.account_feature.count({
        where: { account_id: owner.accountId },
      }),
    ).toBe(0);
  });
});
