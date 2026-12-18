import { PrismaSessionStore } from "@modules/auth/infrastructure/repository/prisma-session-store";
import { requireChannel } from "@core/database/account-features";
import { randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import { noTestDatabase } from "@test/database";
import { PlatformRepository } from "./platform-repository";
describe.skipIf(noTestDatabase)("platform permissions", () => {
  it("requires an operator, explicit removal and the current version", async () => {
    const userId = randomUUID(),
      accountId = randomUUID();
    const store = new PlatformRepository();
    await prisma.account.create({ data: { id: accountId, name: "isolated" } });
    try {
      await expect(store.inspect(userId, accountId)).rejects.toThrow();
      await prisma.platform_operator.create({ data: { user_id: userId } });
      const keys = ["TEMPLATES"];
      const preview = await store.inspect(userId, accountId, keys);
      expect(preview.inactive).toEqual(keys);
      await expect(
        store.inspect(userId, accountId, keys, {
          version: 0,
          confirmed: false,
        }),
      ).rejects.toThrow();
      const apply = () =>
        store.inspect(userId, accountId, keys, { version: 0, confirmed: true });
      const results = await Promise.allSettled([apply(), apply()]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect((await store.inspect(userId, accountId)).selected).toEqual(keys);
      expect(
        await prisma.account_feature_change.count({
          where: { account_id: accountId },
        }),
      ).toBe(1);
    } finally {
      await prisma.platform_operator.deleteMany({ where: { user_id: userId } });
      await prisma.account_feature_change.deleteMany({
        where: { account_id: accountId },
      });
      await prisma.account.delete({ where: { id: accountId } });
    }
  });

  it("rolls a pilot back without granting old seat permissions or changing another account", async () => {
    const operator = randomUUID(),
      pilot = randomUUID(),
      control = randomUUID(),
      member = randomUUID();
    const store = new PlatformRepository();
    await prisma.account.createMany({
      data: [pilot, control].map((id) => ({ id, name: "pilot-test" })),
    });
    try {
      await prisma.platform_operator.create({ data: { user_id: operator } });
      await prisma.user.create({
        data: {
          id: member,
          name: "Test",
          account_id: pilot,
          email: member + "@example.org",
          memberships: {
            create: {
              account_id: pilot,
              role: "USER",
              features: { create: { key: "CONTACTS" } },
            },
          },
        },
      });
      const before = await store.inspect(operator, pilot);
      const limited = before.selected.filter(
        (k) => k !== "CONTACTS" && k !== "CONTACT_IMPORTS",
      );
      const preview = await store.inspect(operator, pilot, limited);
      expect(preview.affectedMembers).toBe(1);
      await store.inspect(operator, pilot, limited, {
        version: before.version,
        confirmed: true,
      });
      const current = await store.inspect(operator, pilot);
      expect(current.rollbackKeys).toEqual(before.selected);
      expect((await store.inspect(operator, control)).version).toBe(0);
      expect((await store.inspect(operator, control)).selected).toEqual(
        before.selected,
      );
      await store.inspect(operator, pilot, current.rollbackKeys!, {
        version: current.version,
        confirmed: false,
      });
      const restored = await store.inspect(operator, pilot);
      expect(restored.selected).toEqual(before.selected);
      expect(restored.version).toBe(2);
      expect(
        await prisma.account_membership_feature.count({
          where: { account_id: pilot },
        }),
      ).toBe(0);
      await expect(
        store.inspect(operator, pilot, limited, {
          version: current.version,
          confirmed: true,
        }),
      ).rejects.toThrow();
    } finally {
      await prisma.platform_operator.deleteMany({
        where: { user_id: operator },
      });
      await prisma.account_feature_change.deleteMany({
        where: { account_id: pilot },
      });
      await prisma.account.deleteMany({
        where: { id: { in: [pilot, control] } },
      });
    }
  });

  it("isolates channel rollout and rollback across simultaneous sessions of one user", async () => {
    const pilot = randomUUID(),
      control = randomUUID(),
      userId = randomUUID();
    const accounts = [pilot, control];
    const platform = new PlatformRepository();
    const sessions = new PrismaSessionStore();
    const pilotSession = randomUUID(),
      controlSession = randomUUID();
    const features = async (sessionId: string) =>
      (await sessions.read(sessionId, userId, 0))?.active?.features;
    const ingest = (id: string) =>
      prisma.$transaction((tx) => requireChannel(tx, id, "INSTAGRAM"));
    await prisma.account.createMany({
      data: accounts.map((id) => ({ id, name: "channel rollout" })),
    });
    try {
      await prisma.user.create({
        data: {
          id: userId,
          account_id: pilot,
          name: "Test",
          email: userId + "@example.org",
          memberships: {
            create: accounts.map((account_id) => ({
              account_id,
              role: "USER" as const,
              features: {
                create: [
                  { key: "INSTAGRAM" },
                  { key: "INSTAGRAM_INTERACTIONS" },
                  { key: "INBOX" },
                ],
              },
            })),
          },
        },
      });
      await prisma.platform_operator.create({ data: { user_id: userId } });
      await prisma.auth_session.createMany({
        data: accounts.map((account_id) => ({
          account_id,
          id: account_id === pilot ? pilotSession : controlSession,
          user_id: userId,
          token_version: 0,
          refresh_hash: randomUUID(),
          expires_at: new Date(Date.now() + 60000),
        })),
      });
      const full = await features(controlSession);
      expect(full).toEqual(
        expect.arrayContaining([
          "INSTAGRAM",
          "INSTAGRAM_INTERACTIONS",
          "INBOX",
        ]),
      );
      expect(await features(pilotSession)).toEqual(full);
      const original = await platform.inspect(userId, pilot);
      const limited = original.selected.filter((key) => key !== "INSTAGRAM");
      const preview = await platform.inspect(userId, pilot, limited);
      expect(preview.inactive).toContain("INSTAGRAM_INTERACTIONS");
      expect(preview.affectedMembers).toBe(1);
      await ingest(pilot);
      const change = await platform.inspect(userId, pilot, limited, {
        version: original.version,
        confirmed: true,
      });
      await expect(ingest(pilot)).rejects.toThrow("Channel unavailable");
      await ingest(control);
      expect(await features(pilotSession)).toEqual(["INBOX"]);
      expect(await features(controlSession)).toEqual(full);
      await platform.inspect(userId, pilot, change.rollbackKeys!, {
        version: change.version,
        confirmed: false,
      });
      await ingest(pilot);
      expect(await features(pilotSession)).toEqual(["INBOX"]);
      expect(await features(controlSession)).toEqual(full);
      expect(
        await prisma.account_feature_change.count({
          where: { account_id: control },
        }),
      ).toBe(0);
    } finally {
      await prisma.platform_operator.deleteMany({ where: { user_id: userId } });
      await prisma.account_feature_change.deleteMany({
        where: { account_id: pilot },
      });
      await prisma.account.deleteMany({ where: { id: { in: accounts } } });
    }
  });
});

it.skipIf(noTestDatabase)(
  "uses active only for provisioning and preserves explicit pilot grants",
  async () => {
    const key = "TEST_" + randomUUID().replaceAll("-", "");
    await prisma.$transaction(async (tx) => {
      const create = async () =>
        (await tx.account.create({ data: { name: "snapshot" } })).id;
      const keys = async (account_id: string) =>
        (await tx.account_feature.findMany({ where: { account_id } }))
          .map((r) => r.key)
          .sort();
      const original = (await tx.feature.findMany({ where: { active: true } }))
        .map((r) => r.key)
        .sort();
      const first = await create();
      expect(await keys(first)).toEqual(original);
      expect((await tx.feature.create({ data: { key } })).active).toBe(false);
      const pilot = await create();
      const channel = await tx.feature.findUniqueOrThrow({
        where: { key: "INSTAGRAM" },
      });
      await tx.feature.update({
        where: { key: channel.key },
        data: { active: false },
      });
      await tx.account_feature.deleteMany({
        where: { account_id: pilot, key: channel.key },
      });
      await tx.account_feature.create({
        data: { account_id: pilot, key: channel.key },
      });
      await requireChannel(tx, pilot, "INSTAGRAM");
      await tx.feature.update({
        where: { key: channel.key },
        data: { active: channel.active },
      });
      if (!channel.active)
        await tx.account_feature.deleteMany({
          where: { account_id: pilot, key: channel.key },
        });
      expect(await keys(pilot)).toEqual(original);
      await tx.account_feature.create({ data: { account_id: pilot, key } });
      const all = [...original, key].sort();
      expect(await keys(pilot)).toEqual(all);
      await tx.feature.update({ where: { key }, data: { active: true } });
      const launched = await create();
      expect(await keys(launched)).toEqual(all);
      await tx.feature.update({ where: { key }, data: { active: false } });
      const later = await create();
      expect(await keys(later)).toEqual(original);
      expect(await keys(first)).toEqual(original);
      expect(await keys(pilot)).toEqual(all);
      expect(await keys(launched)).toEqual(all);
      await tx.account.deleteMany({
        where: { id: { in: [first, pilot, launched, later] } },
      });
      await tx.feature.delete({ where: { key } });
    });
  },
);
