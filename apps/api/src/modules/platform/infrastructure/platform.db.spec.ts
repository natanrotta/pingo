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
});
