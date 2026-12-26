import type { Request, Response } from "express";
import { AccountWebhookController } from "./account-webhook.controller";

const execute = vi.hoisted(() => vi.fn());
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => ({ execute })) },
}));

const controller = new AccountWebhookController();
const body = { some: "body" };

describe("AccountWebhookController", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ["operations", {}, 200, ["acc", { view: "queue" }]],
    ["list", {}, 200, ["acc"]],
    ["create", {}, 201, ["acc", body, "u1"]],
    ["update", { id: "w1" }, 200, ["acc", "w1", body, "u1"]],
    ["test", { id: "w1" }, 200, ["acc", "w1", body, "u1"]],
    ["listDead", { id: "w1" }, 200, ["acc", "w1"]],
    ["resend", { id: "w1" }, 202, ["acc", "w1", undefined]],
    ["resend", { id: "w1", deliveryId: "d1" }, 202, ["acc", "w1", "d1"]],
  ] as const)(
    "%s of %o → %i, for the session's account",
    async (action, params, code, args) => {
      execute.mockResolvedValue("result");
      const json = vi.fn();
      const status = vi.fn(() => ({ json }));
      await controller[action](
        {
          params,
          query: { view: "queue" },
          body,
          auth: { accountId: "acc", userId: "u1" },
        } as unknown as Request,
        { status } as unknown as Response,
      );
      expect(execute).toHaveBeenCalledExactlyOnceWith(...args);
      expect(status).toHaveBeenCalledWith(code);
      expect(json).toHaveBeenCalledWith({ ok: true, data: "result" });
    },
  );

  it("delete → 204", async () => {
    const send = vi.fn();
    const status = vi.fn(() => ({ send }));
    await controller.delete(
      {
        params: { id: "w1" },
        auth: { accountId: "acc", userId: "u1" },
      } as unknown as Request,
      { status } as unknown as Response,
    );
    expect(execute).toHaveBeenCalledExactlyOnceWith("acc", "w1", "u1");
    expect(status).toHaveBeenCalledWith(204);
  });
});
