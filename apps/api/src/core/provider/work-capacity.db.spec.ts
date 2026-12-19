import { randomUUID } from "node:crypto";
import { noTestDatabase } from "@test/database";
import { PostgresWorkCapacity } from "./work-capacity";

describe.skipIf(noTestDatabase)("account work slots", () => {
  it.each([
    ["imports", 2],
    ["exports", 2],
    ["reports", 3],
  ] as const)(
    "shares %s between workers and returns capacity on failure",
    async (kind, max) => {
      const left = new PostgresWorkCapacity(),
        right = new PostgresWorkCapacity();
      const id = randomUUID();
      let active = 0;
      let release!: () => void;
      const wait = new Promise<void>((resolve) => {
        release = resolve;
      });
      const held = Array.from({ length: max }, () =>
        left.run(id, kind, async () => {
          active++;
          await wait;
        }),
      );
      try {
        await vi.waitFor(() => expect(active).toBe(max));
        const excess = vi.fn();
        await expect(right.run(id, kind, excess)).rejects.toMatchObject({
          statusCode: 429,
          details: { retryAfter: 5 },
        });
        expect(excess).not.toHaveBeenCalled();
        expect(await right.run(randomUUID(), kind, async () => 42)).toBe(42);
        release();
        await Promise.all(held);
        await expect(
          right.run(id, kind, async () => {
            throw new Error("provider");
          }),
        ).rejects.toThrow("provider");
        expect(await left.run(id, kind, async () => 42)).toBe(42);
      } finally {
        release();
        await Promise.allSettled(held);
        await Promise.all([left.close(), right.close()]);
      }
    },
  );
});
