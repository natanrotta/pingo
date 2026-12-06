import type { AddressInfo } from "node:net";
import express from "express";
import { emailWebhookRoutes } from "./email-webhook.routes";

const useCase = vi.hoisted(() => ({ execute: vi.fn(), warn: vi.fn() }));
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => useCase) },
}));
vi.mock("@core/http/middlewares/rate-limit-store", () => ({
  createRateLimitStore: () => undefined,
}));

describe("MillionSend webhook route (public, signed)", () => {
  let server: ReturnType<express.Express["listen"]>;
  let base: string;
  const signed = {
    "webhook-id": "msg_1",
    "webhook-timestamp": "1700000000",
    "webhook-signature": "v1,abc",
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    useCase.execute.mockResolvedValue("done");
    const app = express();
    // A JSON parser after the route must never see its body.
    app.use("/api/webhooks/millionsend", emailWebhookRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/webhooks/millionsend`;
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  it("hands over the exact bytes that were signed, and answers 204", async () => {
    // Re-serialised, this body would not be the same bytes.
    const raw =
      '{ "type" : "email.sent",  "data": {"email_id":"e-1","n":"ã"} }';
    const response = await fetch(`${base}/conn-1`, {
      method: "POST",
      headers: { ...signed, "content-type": "application/json" },
      body: raw,
    });
    expect(response.status).toBe(204);
    const input = useCase.execute.mock.calls[0]![0];
    expect(input.connectionId).toBe("conn-1");
    expect(Buffer.from(input.body).equals(Buffer.from(raw, "utf8"))).toBe(true);
  });

  it("refuses an unsigned call with a bare 401, without reading it", async () => {
    const response = await fetch(`${base}/conn-1`, {
      method: "POST",
      body: "{}",
    });
    expect(response.status).toBe(401);
    expect(await response.text()).toBe("Unauthorized");
    expect(useCase.execute).not.toHaveBeenCalled();
  });

  it("refuses a body over 256 KB", async () => {
    const response = await fetch(`${base}/conn-1`, {
      method: "POST",
      headers: signed,
      body: "x".repeat(257 * 1024),
    });
    expect(response.status).toBe(413);
    expect(useCase.execute).not.toHaveBeenCalled();
  });

  it("answers what the delivery came to: 401 refused, 503 retry", async () => {
    useCase.execute.mockResolvedValueOnce("refused");
    expect(
      (
        await fetch(`${base}/conn-1`, {
          method: "POST",
          headers: signed,
          body: "{}",
        })
      ).status,
    ).toBe(401);
    useCase.execute.mockResolvedValueOnce("retry");
    expect(
      (
        await fetch(`${base}/conn-1`, {
          method: "POST",
          headers: signed,
          body: "{}",
        })
      ).status,
    ).toBe(503);
  });
});
