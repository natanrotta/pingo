import { randomBytes } from "node:crypto";

/** 32 random bytes in the form of Standard Webhooks. */
export const newAccountWebhookSecret = (): string =>
  `whsec_${randomBytes(32).toString("base64")}`;
