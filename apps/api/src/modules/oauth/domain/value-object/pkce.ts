import { createHash, timingSafeEqual } from "node:crypto";

/** The only challenge method: `plain` gives no protection. */
export const PKCE_METHOD = "S256";

/** BASE64URL(SHA-256(x)) is always 43 characters. */
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
/** RFC 7636 §4.1. */
const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;

export const isCodeChallenge = (value: string): boolean =>
  CHALLENGE.test(value);

/** Whether `verifier` is what the client hashed into `challenge` when it asked
 *  for the code. */
export function verifiesChallenge(
  verifier: string,
  challenge: string,
): boolean {
  if (!VERIFIER.test(verifier)) return false;
  const computed = Buffer.from(
    createHash("sha256").update(verifier).digest("base64url"),
  );
  const expected = Buffer.from(challenge);
  return (
    computed.length === expected.length && timingSafeEqual(computed, expected)
  );
}
