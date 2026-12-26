import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { container, DI_TOKENS } from "@core/container";
import { env } from "@core/config";
import { prisma } from "@core/database/prisma/prisma-client";
import type { IMailProvider } from "@shared/provider";

// Control and loaded phases use the same synthetic user, Express server and DB
// pool as the workers. Only the mailbox and destination are test doubles.
export async function startTraffic() {
  assert.equal(env.REDIS_HOST, "127.0.0.1");
  assert(env.REDIS_PORT > 1024);
  assert(!env.RESEND_API_KEY && !env.WHATSAPP_ENABLED);
  const email = "load-" + randomUUID() + "@example.com";
  let pin: string | undefined;
  container.registerInstance<IMailProvider>(DI_TOKENS.MailProvider, {
    async send({ to, text }) {
      if (to === email) pin = /: ([0-9]{6})$/m.exec(text)?.[1];
    },
  });
  const { app } = await import("../src/core/http/index.js");
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port + "/api";
  const headers = new Headers({ "Content-Type": "application/json" });
  const request = async (method: string, path: string, body?: object) => {
    const response = await fetch(base + path, {
      method,
      headers,
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    assert(response.ok, `${method} ${path}: ${response.status}`);
    return response;
  };
  async function authorize(response: Response) {
    const { data } = (await response.json()) as {
      data: { token: string; csrfToken: string };
    };
    headers.set("Authorization", "Bearer " + data.token);
    headers.set("Cookie", "pingo_csrf=" + data.csrfToken);
    headers.set("X-CSRF-Token", data.csrfToken);
  }
  await authorize(
    await request("POST", "/auth/sign-up", {
      email,
      name: "Load",
      password: randomUUID() + "A1!",
    }),
  );
  await request("POST", "/auth/email-verification/send", {});
  assert(pin);
  await authorize(
    await request("POST", "/auth/email-verification/verify", { pin }),
  );
  const { account_id: accountId } = await prisma.user.findUniqueOrThrow({
    where: { email },
    select: { account_id: true },
  });
  return {
    accountId,
    async sample() {
      const t = Date.now();
      const read = await request(
        "GET",
        "/account-webhooks/operations?view=queue",
      );
      await read.arrayBuffer();
      const start = Date.now();
      const write = await request("PUT", "/auth/profile", {
        name: "Sample " + randomUUID(),
      });
      await write.arrayBuffer();
      return { read: start - t, write: Date.now() - start };
    },
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
