import { PrismaUserRepository } from "@modules/user/infrastructure/repository/prisma-user-repository";
import { PrismaPasswordResetTokenRepository } from "./prisma-password-reset-token-repository";
import { randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import { noTestDatabase } from "@test/database";
import { PLATFORM_FEATURES } from "@pingo/shared-types";
import { PrismaLoginChallenge } from "./prisma-login-challenge";
describe.skipIf(noTestDatabase)("Login codes", () => {
  const store = new PrismaLoginChallenge();
  let accountId: string, userId: string, id: string;
  beforeEach(async () => {
    accountId = randomUUID();
    userId = randomUUID();
    id = randomUUID();
    await prisma.account.create({ data: { id: accountId, name: "spec" } });
    await prisma.user.create({
      data: {
        id: userId,
        account_id: accountId,
        name: "test",
        email: userId + "@example.org",
      },
    });
    await store.issue({ userId, version: 0 }, id, "correct", false);
  });
  afterEach(async () => {
    await prisma.account.delete({ where: { id: accountId } });
  });
  it("seeds only the launch catalog", async () => {
    const grants = await prisma.account_feature.findMany({
      where: { account_id: accountId },
    });
    expect(grants.map((g) => g.key).sort()).toEqual(
      [...PLATFORM_FEATURES].sort(),
    );
  });
  it("consumes once under contention", async () => {
    const results = await Promise.all([
      store.consume(id, "correct"),
      store.consume(id, "correct"),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });
  it("rejects expired codes and caps a resend at the original window", async () => {
    const now = Date.now();
    const created = now - 11 * 60_000;
    await prisma.login_challenge.update({
      where: { id },
      data: {
        created_at: new Date(created),
        sent_at: new Date(created),
        expires_at: new Date(created + 10 * 60_000),
      },
    });
    expect(await store.consume(id, "correct")).toBeNull();
    const expiry = await store.issue({ userId, version: 0 }, id, "new", true);
    expect(expiry.getTime()).toBe(created + 15 * 60_000);
    expect(await store.consume(id, "new")).toEqual({ userId, version: 0 });
  });

  it("reserves only one remaining send under concurrent resends", async () => {
    await prisma.login_challenge.update({
      where: { id },
      data: { sends: 2, sent_at: new Date(Date.now() - 61_000) },
    });
    const results = await Promise.allSettled(
      ["left", "right"].map((hash) =>
        store.issue({ userId, version: 0 }, id, hash, true),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const row = await prisma.login_challenge.findUniqueOrThrow({
      where: { id },
    });
    expect(row.sends).toBe(3);
    expect(row.code_hash).toBe(
      results[0]?.status === "fulfilled" ? "left" : "right",
    );
  });

  it("keeps failed attempts across resends", async () => {
    await expect(
      store.issue({ userId, version: 0 }, id, "next", true),
    ).rejects.toThrow();
    for (let n = 0; n < 4; n++)
      expect(await store.consume(id, "wrong")).toBeNull();
    await prisma.login_challenge.update({
      where: { id },
      data: { sent_at: new Date(Date.now() - 61000) },
    });
    await store.issue({ userId, version: 0 }, id, "next", true);
    expect(await store.consume(id, "correct")).toBeNull();
    expect(await store.consume(id, "next")).toBeNull();
  });

  it("expires only the send that failed and preserves the send budget", async () => {
    await store.deliveryFailed(id, "previous");
    const row = await prisma.login_challenge.findUniqueOrThrow({
      where: { id },
    });
    expect(row.expires_at.getTime()).toBeGreaterThan(Date.now());
    await store.deliveryFailed(id, "correct");
    expect(await store.consume(id, "correct")).toBeNull();
    await expect(
      store.issue({ userId, version: 0 }, id, "again", true),
    ).rejects.toThrow();
  });
  it("consumes a recovery link exactly once and revokes outstanding credentials", async () => {
    const users = new PrismaUserRepository(),
      tokens = new PrismaPasswordResetTokenRepository();
    await prisma.user.update({
      where: { id: userId },
      data: { password: "old" },
    });
    const expiresAt = new Date(Date.now() + 90000);
    await users.setTokenData(userId, {
      sessionId: randomUUID(),
      tokenVersion: 0,
      tokenExpiresAt: expiresAt,
      refreshTokenHash: randomUUID(),
      refreshTokenExpiresAt: expiresAt,
    });
    const issue = () =>
      tokens.create({ userId, tokenHash: randomUUID(), expiresAt });
    const stale = await issue();
    const current = await issue();
    expect(await users.resetPassword(userId, stale.id, "stale")).toBe(false);
    const claims = await Promise.all(
      ["first", "second"].map((password) =>
        users.resetPassword(userId, current.id, password),
      ),
    );
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(
      await prisma.user.findUnique({ where: { id: userId } }),
    ).toMatchObject({
      password: claims[0] ? "first" : "second",
      token_version: 1,
    });
    expect(
      await prisma.auth_session.count({ where: { user_id: userId } }),
    ).toBe(0);
    expect(await store.consume(id, "correct")).toBeNull();
  });
});
