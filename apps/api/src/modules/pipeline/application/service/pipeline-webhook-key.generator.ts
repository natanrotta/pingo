import { randomInt } from "node:crypto";
import {
  PIPELINE_WEBHOOK_ID_PREFIX,
  PIPELINE_WEBHOOK_TOKEN_PREFIX,
} from "@pingo/shared-types";

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** `length` characters of base62, each drawn from the system's CSPRNG with
 *  no bias. */
const randomBase62 = (length: number): string =>
  Array.from({ length }, () => BASE62[randomInt(BASE62.length)]).join("");

/** The id in a webhook's URL: `wh_` + 16 base62 (~95 bits), never reused. */
export const newWebhookPublicId = (): string =>
  `${PIPELINE_WEBHOOK_ID_PREFIX}${randomBase62(16)}`;

/** The optional token of a webhook: `whsec_` + 24 base62 (~143 bits). */
export const newWebhookToken = (): string =>
  `${PIPELINE_WEBHOOK_TOKEN_PREFIX}${randomBase62(24)}`;

/** What a public id looks like: anything else is not looked up. */
export const isWebhookPublicId = (value: string): boolean =>
  /^wh_[0-9A-Za-z]{16}$/.test(value);
