import { createHmac, timingSafeEqual } from "node:crypto";

/** How far a delivery's timestamp may be from now, either way (Standard
 *  Webhooks' recommendation, and MillionSend's). */
export const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

const SECRET_PREFIX = "whsec_";

/** At most this many `v1,` candidates are tried (a rotation sends two): more
 *  is not MillionSend, and would only cost HMAC comparisons. */
export const MAX_SIGNATURE_CANDIDATES = 5;

/** The three headers of a Standard Webhooks delivery (`webhook-*`, also sent
 *  as `svix-*`). */
export interface StandardWebhookHeaders {
  id: string | undefined;
  timestamp: string | undefined;
  signature: string | undefined;
}

export type StandardWebhookCheck =
  "valid" | "missing_headers" | "stale" | "bad_signature";

/** The key of a `whsec_<base64>` secret: the bytes of its base64. */
export function webhookSecretKey(secret: string): Buffer {
  const encoded = secret.startsWith(SECRET_PREFIX)
    ? secret.slice(SECRET_PREFIX.length)
    : secret;
  return Buffer.from(encoded, "base64");
}

/** `base64(HMAC-SHA256(key, "<id>.<timestamp>.<body>"))`, over the body's
 *  exact bytes. */
export function standardWebhookSignature(
  secret: string,
  id: string,
  timestamp: string,
  body: Buffer,
): string {
  return createHmac("sha256", webhookSecretKey(secret))
    .update(`${id}.${timestamp}.`)
    .update(body)
    .digest("base64");
}

/**
 * Checks a delivery against `secret`, on the raw body: the timestamp within
 * five minutes of `now`, and any of the space-separated `v1,<base64>`
 * candidates (two during a rotation of the secret; more than
 * `MAX_SIGNATURE_CANDIDATES` is refused) matching, compared in constant time.
 */
export function verifyStandardWebhook(
  secret: string,
  headers: StandardWebhookHeaders,
  body: Buffer,
  now: Date,
): StandardWebhookCheck {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return "missing_headers";
  if (!/^\d{1,12}$/.test(timestamp)) return "stale";
  const age = Math.abs(now.getTime() / 1000 - Number(timestamp));
  if (age > WEBHOOK_TOLERANCE_SECONDS) return "stale";

  const expected = Buffer.from(
    standardWebhookSignature(secret, id, timestamp, body),
    "base64",
  );
  const candidates = signature.split(" ");
  if (candidates.length > MAX_SIGNATURE_CANDIDATES) return "bad_signature";
  const matches = candidates.some((candidate) => {
    const [version, value] = candidate.split(",", 2);
    if (version !== "v1" || !value) return false;
    const given = Buffer.from(value, "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
  return matches ? "valid" : "bad_signature";
}
