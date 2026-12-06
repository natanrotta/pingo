import { createHmac, timingSafeEqual } from "node:crypto";
import { isPublicHttpsUrl } from "@core/config/schema/core.schema";
import type { IEmailUnsubscribeLinks } from "@modules/email-marketing/domain/provider/email-unsubscribe-links.interface";

/** The public path of the links; `app.ts` mounts its routes there. */
export const EMAIL_UNSUBSCRIBE_PATH = "/api/email/unsubscribe";

/** The token format this server signs; a new one would add `v2`. */
const VERSION = "v1";

/** A recipient id, as the tables make them (a uuid) or the specs do. */
const RECIPIENT_ID = /^[A-Za-z0-9-]{1,64}$/;

interface Options {
  /** A localhost or http base is accepted (local and test only). */
  allowLocalBase?: boolean;
}

/**
 * Tokens `v1.<recipient id>.<HMAC-SHA256 of "v1.<id>", base64url>`. The HMAC
 * key is derived from a server secret that already exists (no new env): a
 * key of its own, so a token never helps against the secret's other uses.
 *
 * `secrets[0]` signs; every one of them verifies. A rotation of the secret
 * keeps the previous one after it so the links of mail already sent still
 * work.
 */
export class HmacUnsubscribeLinks implements IEmailUnsubscribeLinks {
  private readonly keys: Buffer[];
  readonly usable: boolean;

  constructor(
    secrets: readonly string[],
    private readonly apiPublicUrl: string,
    options: Options = {},
  ) {
    if (secrets.length === 0) throw new Error("No unsubscribe secret");
    this.keys = secrets.map((secret) =>
      createHmac("sha256", secret)
        .update(`pingo/email-unsubscribe/${VERSION}`)
        .digest(),
    );
    this.usable =
      options.allowLocalBase === true || isPublicHttpsUrl(apiPublicUrl);
  }

  private sign(key: Buffer, payload: string): Buffer {
    return createHmac("sha256", key).update(payload).digest();
  }

  urlFor(recipientId: string): string {
    const base = this.apiPublicUrl.replace(/\/+$/, "");
    const payload = `${VERSION}.${recipientId}`;
    const signature = this.sign(this.keys[0] as Buffer, payload).toString(
      "base64url",
    );
    return `${base}${EMAIL_UNSUBSCRIBE_PATH}/${payload}.${signature}`;
  }

  verify(token: string): string | null {
    const [version, recipientId, signature, ...rest] = token.split(".");
    if (version !== VERSION || rest.length > 0) return null;
    if (!recipientId || !RECIPIENT_ID.test(recipientId) || !signature) {
      return null;
    }
    const given = Buffer.from(signature, "base64url");
    const payload = `${VERSION}.${recipientId}`;
    const matches = this.keys.some((key) => {
      const expected = this.sign(key, payload);
      return (
        given.length === expected.length && timingSafeEqual(given, expected)
      );
    });
    return matches ? recipientId : null;
  }
}
