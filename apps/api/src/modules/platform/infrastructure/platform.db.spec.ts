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
});
