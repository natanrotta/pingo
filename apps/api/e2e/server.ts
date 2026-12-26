// Test-only entrypoint. Deliver the synthetic users' real auth codes to the
// runner's private directory, without printing codes or sending external mail.
import "reflect-metadata";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { container, DI_TOKENS } from "@core/container";
import type { IMailProvider } from "@shared/provider";

const inbox = process.env["E2E_MAIL_DIR"];
const database = new URL(process.env["DATABASE_URL"] ?? "");
if (
  !inbox ||
  process.env["NODE_ENV"] !== "local" ||
  process.env["API_PORT"] !== "3334" ||
  !["localhost", "127.0.0.1", "[::1]"].includes(database.hostname) ||
  database.port !== "5433" ||
  database.pathname !== "/pingo_e2e"
) {
  throw new Error("The test mailbox requires the isolated E2E API");
}
const mailDir = inbox;
container.registerInstance<IMailProvider>(DI_TOKENS.MailProvider, {
  async send({ to, text }) {
    const code = /(?: · |: )([0-9]{6})$/m.exec(text)?.[1];
    if (code && /^(?:demo|e2e\+[a-z0-9-]+)@example\.com$/.test(to)) {
      writeFileSync(join(mailDir, to), code, { mode: 0o600 });
    }
  },
});
void import("../src/main.js");
