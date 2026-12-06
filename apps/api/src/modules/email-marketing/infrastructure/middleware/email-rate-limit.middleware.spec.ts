import type { AddressInfo } from "node:net";
import express from "express";
import { ErrorCodes } from "@shared/error";
import {
  emailCampaignWriteRateLimit,
  emailConnectionRateLimit,
  emailTestSendRateLimit,
  emailUnsubscribeOneClickRateLimit,
  emailUnsubscribePageRateLimit,
  emailWebhookIpRateLimitOf,
  emailWebhookRateLimitOf,
} from "./email-rate-limit.middleware";

vi.mock("@core/http/middlewares/rate-limit-store", () => ({
  createRateLimitStore: () => undefined,
}));

describe("e-mail marketing limiters", () => {
  let server: ReturnType<express.Express["listen"]>;
  let post: (path: string, account: string, ip?: string) => Promise<Response>;
  let get: (path: string) => Promise<Response>;

  beforeEach(async () => {
    const app = express();
    // The webhook specs set the caller's address through X-Forwarded-For.
    app.set("trust proxy", true);
    app.use((req, _res, next) => {
      req.auth = {
        userId: `user-of-${req.header("account")}-${Math.random()}`,
        accountId: req.header("account"),
      } as typeof req.auth;
      next();
    });
    app.post("/test", emailTestSendRateLimit, (_req, res) =>
      res.sendStatus(200),
    );
    app.post("/connection", emailConnectionRateLimit, (_req, res) =>
      res.sendStatus(200),
    );
    app.post("/campaigns", emailCampaignWriteRateLimit, (_req, res) =>
      res.sendStatus(200),
    );
    app.get("/unsubscribe", emailUnsubscribePageRateLimit, (_req, res) =>
      res.sendStatus(200),
    );
    app.post("/unsubscribe", emailUnsubscribeOneClickRateLimit, (_req, res) =>
      res.sendStatus(204),
    );
    app.post(
      "/webhook/:connectionId",
      emailWebhookRateLimitOf(3),
      (_req, res) => res.sendStatus(204),
    );
    app.post(
      "/webhook-ip/:connectionId",
      emailWebhookIpRateLimitOf(4),
      emailWebhookRateLimitOf(100),
      (_req, res) => res.sendStatus(204),
    );
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const { port } = server.address() as AddressInfo;
    post = (path, account, ip = "198.51.100.1") =>
      fetch(`http://127.0.0.1:${port}${path}`, {
        method: "POST",
        headers: { account, "x-forwarded-for": ip },
      });
    get = (path) => fetch(`http://127.0.0.1:${port}${path}`);
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  it("allows 5 test sends a minute to each account, whichever user sends", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await post("/test", "a1")).status).toBe(200);
    }
    const refused = await post("/test", "a1");
    expect(refused.status).toBe(429);
    expect(await refused.json()).toMatchObject({
      ok: false,
      error: { code: ErrorCodes.RATE_LIMIT },
    });
    expect((await post("/test", "a2")).status).toBe(200);
  });

  it("allows 10 key saves or connection tests a minute to each account", async () => {
    for (let i = 0; i < 10; i++) {
      expect((await post("/connection", "a1")).status).toBe(200);
    }
    expect((await post("/connection", "a1")).status).toBe(429);
    expect((await post("/connection", "a2")).status).toBe(200);
  });

  it("allows 20 campaign writes, previews or splits a minute to each account", async () => {
    for (let i = 0; i < 20; i++) {
      expect((await post("/campaigns", "a1")).status).toBe(200);
    }
    expect((await post("/campaigns", "a1")).status).toBe(429);
    expect((await post("/campaigns", "a2")).status).toBe(200);
  });

  it("allows 30 unsubscribe pages a minute per IP, with no session", async () => {
    for (let i = 0; i < 30; i++) {
      expect((await get("/unsubscribe")).status).toBe(200);
    }
    expect((await get("/unsubscribe")).status).toBe(429);
  });

  it("allows 600 one-click unsubscribes a minute per IP (a mail provider's shared IPs), apart from the page's limit", async () => {
    for (let i = 0; i < 30; i++) await get("/unsubscribe");
    expect((await get("/unsubscribe")).status).toBe(429);
    for (let i = 0; i < 600; i++) {
      expect((await post("/unsubscribe", `any-${i}`)).status).toBe(204);
    }
    expect((await post("/unsubscribe", "other")).status).toBe(429);
  }, 30_000);

  it("limits MillionSend's webhook per connection and address, with a bare 429 and Retry-After", async () => {
    for (let i = 0; i < 3; i++) {
      expect((await post("/webhook/c1", "any")).status).toBe(204);
    }
    const refused = await post("/webhook/c1", "any");
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await refused.text()).toBe("Too Many Requests");
    expect((await post("/webhook/c2", "any")).status).toBe(204);
    // Someone else hammering c1 does not spend MillionSend's budget for it.
    expect((await post("/webhook/c1", "any", "203.0.113.9")).status).toBe(204);
  });

  it("limits MillionSend's webhook per address first, whatever connection id it names", async () => {
    for (let i = 0; i < 4; i++) {
      expect((await post(`/webhook-ip/made-up-${i}`, "any")).status).toBe(204);
    }
    const refused = await post("/webhook-ip/made-up-9", "any");
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(
      (await post("/webhook-ip/made-up-9", "any", "203.0.113.9")).status,
    ).toBe(204);
  });
});
