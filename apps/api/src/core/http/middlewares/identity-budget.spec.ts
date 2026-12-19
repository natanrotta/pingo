import type { Request, Response } from "express";
import { identityBudget } from "./identity-budget";

vi.mock("@core/database/prisma/prisma-client", () => ({
  prisma: {
    $queryRaw: vi.fn().mockRejectedValue(new Error("connection lost")),
  },
}));

it.each(["password", "recovery"] as const)(
  "blocks %s on persistent counter failure",
  async (purpose) => {
    const error = await new Promise<unknown>((resolve) =>
      identityBudget(purpose)(
        { body: { email: "test@example.org" } } as Request,
        {} as Response,
        resolve,
      ),
    );
    expect(error).toMatchObject({
      statusCode: 503,
      details: { retryAfter: 5 },
    });
  },
);
