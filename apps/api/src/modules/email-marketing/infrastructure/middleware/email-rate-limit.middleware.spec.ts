import type { AddressInfo } from "node:net";
import express from "express";
import { ErrorCodes } from "@shared/error";
import {
  emailConnectionRateLimit,
  emailTestSendRateLimit,
} from "./email-rate-limit.middleware";

vi.mock("@core/http/middlewares/rate-limit-store", () => ({
  createRateLimitStore: () => undefined,
}));

describe("e-mail marketing limiters", () => {
  let server: ReturnType<express.Express["listen"]>;
  let post: (path: string, account: string) => Promise<Response>;

  beforeEach(async () => {
    const app = express();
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
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const { port } = server.address() as AddressInfo;
    post = (path, account) =>
      fetch(`http://127.0.0.1:${port}${path}`, {
        method: "POST",
        headers: { account },
      });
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
});
