import { randomUUID } from "node:crypto";
import { prisma } from "./prisma/prisma-client";
import { budgetDigest, consumeBudget } from "./request-budget";
import { noTestDatabase } from "@test/database";
import { TooManyRequestsError } from "@shared/error";

describe.skipIf(noTestDatabase)("shared request budgets", () => {
  it.each([
    ["password", 5, 900],
    ["recovery", 5, 3600],
    ["invitation", 30, 3600],
  ] as const)(
    "bounds concurrent %s requests without extending the window",
    async (purpose, limit, seconds) => {
      const identity = randomUUID() + "@example.org";
      const digest = budgetDigest(purpose, identity);
      const where = { digest };
      const run = () => consumeBudget(prisma, purpose, identity);
      try {
        const wave = await Promise.allSettled(
          Array.from({ length: limit + 4 }, run),
        );
        expect(wave.filter((r) => r.status === "fulfilled")).toHaveLength(
          limit,
        );
        const row = await prisma.request_budget.findUniqueOrThrow({ where });
        expect(row.digest).not.toContain(identity);
        expect(row.hits).toBe(limit + 1);
        await expect(
          consumeBudget(prisma, purpose, " " + identity.toUpperCase() + " "),
        ).rejects.toMatchObject({
          statusCode: 429,
          details: { retryAfter: expect.any(Number) },
        });
        expect(
          (await prisma.request_budget.findUniqueOrThrow({ where })).expires_at,
        ).toEqual(row.expires_at);
        for (const r of wave)
          if (r.status === "rejected") {
            expect(r.reason).toBeInstanceOf(TooManyRequestsError);
            expect(r.reason.details.retryAfter).toBeGreaterThan(0);
            expect(r.reason.details.retryAfter).toBeLessThanOrEqual(seconds);
          }
        await prisma.request_budget.update({
          where,
          data: { expires_at: new Date(0) },
        });
        await run();
        expect(
          (await prisma.request_budget.findUniqueOrThrow({ where })).hits,
        ).toBe(1);
      } finally {
        await prisma.request_budget.deleteMany({ where });
      }
    },
  );
});
