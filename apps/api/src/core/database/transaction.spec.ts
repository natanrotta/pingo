import { Prisma } from "@generated/prisma/client";
import { isDeadlock } from "./prisma/prisma-error-mapper";
import { retryDeadlock } from "./transaction";

const raw = (originalCode: string) =>
  new Prisma.PrismaClientKnownRequestError("Raw query failed", {
    code: "P2010",
    clientVersion: "test",
    meta: {
      driverAdapterError: {
        name: "DriverAdapterError",
        cause: { originalCode, kind: "postgres" },
      },
    },
  });

describe("retryDeadlock", () => {
  it("tells a deadlock, as a raw query or as Prisma's write conflict", () => {
    expect(isDeadlock(raw("40P01"))).toBe(true);
    expect(isDeadlock(raw("40001"))).toBe(true);
    expect(
      isDeadlock(
        new Prisma.PrismaClientKnownRequestError("conflict", {
          code: "P2034",
          clientVersion: "test",
        }),
      ),
    ).toBe(true);
    expect(isDeadlock(raw("23505"))).toBe(false);
    expect(isDeadlock(new Error("boom"))).toBe(false);
  });

  it("runs a deadlocked transaction again, until it goes through", async () => {
    const run = vi
      .fn()
      .mockRejectedValueOnce(raw("40P01"))
      .mockResolvedValueOnce("done");
    expect(await retryDeadlock(run)).toBe("done");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("gives up after three deadlocks, and never retries another error", async () => {
    const deadlocked = vi.fn().mockRejectedValue(raw("40P01"));
    await expect(retryDeadlock(deadlocked)).rejects.toThrow("Raw query failed");
    expect(deadlocked).toHaveBeenCalledTimes(3);

    const unique = vi.fn().mockRejectedValue(raw("23505"));
    await expect(retryDeadlock(unique)).rejects.toThrow();
    expect(unique).toHaveBeenCalledTimes(1);
  });
});
