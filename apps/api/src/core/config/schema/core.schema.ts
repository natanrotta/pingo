import { z } from "zod";
import { envFlag } from "./primitives";

export const LOCAL_API_PUBLIC_URL = "http://localhost:4444";

export const coreSchema = z.object({
  NODE_ENV: z
    .enum(["local", "development", "staging", "production", "test"])
    .default("local"),
  // Local quick login (`/api/dev/*`): signs in as any user with no password. It
  // needs this flag AND NODE_ENV=local, because NODE_ENV defaults to "local" and
  // so is never enough on its own.
  DEV_QUICK_LOGIN_ENABLED: envFlag(),
  API_PORT: z.coerce.number().default(3333),
  // Allowed CORS origin(s). NEVER "*" in production.
  ALLOWED_ORIGIN: z.string().min(1, "ALLOWED_ORIGIN must be set").default("*"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace"])
    .default("info"),
  // Ceiling for the graceful shutdown (core/service/lifecycle). Keep it BELOW
  // the orchestrator's kill grace (infra/app/docker-compose.prod.yml: 60 s) so
  // a hung teardown still ends in our own exit code, not a SIGKILL. The
  // `.max()` machine-enforces that: after a crash this is also the longest the
  // process may linger.
  SHUTDOWN_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .positive()
    .max(60_000)
    .default(30_000),
  // Where the world reaches this API. Two owners: the webhook URL pasted in
  // Meta's console (official channels), and the unsubscribe link and
  // `List-Unsubscribe` header of every campaign e-mail (email-marketing).
  API_PUBLIC_URL: z.string().url().default(LOCAL_API_PUBLIC_URL),
});

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "0.0.0.0"]);

/** Whether `url` can be a link in an e-mail a person gets: https, a real
 *  host, not a template value. */
export function isPublicHttpsUrl(url: string): boolean {
  if (/[<>]/.test(url)) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      !LOCAL_HOSTS.has(parsed.hostname) &&
      !parsed.hostname.endsWith(".localhost")
    );
  } catch {
    return false;
  }
}

/** Outside local and test, the API's public URL is in every campaign e-mail
 *  and in Meta's console: the localhost default, http or a template value
 *  would send people to a dead or insecure link. */
export const refineCore = (
  cfg: z.infer<typeof coreSchema>,
  ctx: z.RefinementCtx,
): void => {
  if (["local", "test"].includes(cfg.NODE_ENV)) return;
  if (isPublicHttpsUrl(cfg.API_PUBLIC_URL)) return;
  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    path: ["API_PUBLIC_URL"],
    message:
      "API_PUBLIC_URL must be this API's public https URL (it is in every campaign e-mail's unsubscribe link and in Meta's webhook)",
  });
};
