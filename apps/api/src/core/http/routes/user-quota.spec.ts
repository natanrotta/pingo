import type { AddressInfo } from "node:net";
import { container } from "@core/container";
import { app } from "../app";

vi.hoisted(() => {
  process.env["REDIS_HOST"] = "";
  process.env["RATE_LIMIT_USER_MAX"] = "1";
  process.env["RATE_LIMIT_GLOBAL_MAX"] = "3";
});

vi.mock("../middlewares/rate-limit-store", () => ({
  createRateLimitStore: () => undefined,
}));

it("shares a quota across sessions, isolates users behind one IP and preserves the global cap", async () => {
  container.registerInstance("JwtProvider", {
    verify: (sessionId: string) => ({
      userId: sessionId.split("-")[0],
      sessionId,
      tokenVersion: 1,
    }),
  });
  container.registerInstance("UserRepository", {
    findById: async () => ({ tokenVersion: 1, language: "en" }),
  });
  container.registerInstance("SessionStore", {
    read: async () => ({ active: { id: "account", features: [] } }),
  });

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address() as AddressInfo;
  // An account without PUBLIC_API reaches the feature guard after both limits.
  const request = (session: string) =>
    fetch(`http://127.0.0.1:${port}/api/account`, {
      headers: { Authorization: "Bearer " + session },
    });
  try {
    expect((await request("alice-phone")).status).toBe(403);
    const denied = await request("alice-desktop");
    expect(denied.status).toBe(429);
    expect(Number(denied.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await request("bob-phone")).status).toBe(403);
    expect((await request("carol-phone")).status).toBe(429);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
