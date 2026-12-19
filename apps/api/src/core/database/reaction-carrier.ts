import { Prisma } from "@generated/prisma/client";

import {
  CARRIER_TYPES,
  REACTION_CARRIER_TYPE,
} from "@shared/util/message-carrier";
export * from "@shared/util/message-carrier";
/** The `where` of the messages that are not a carrier. */
export const NOT_A_CARRIER = {
  content_type: { notIn: [...CARRIER_TYPES] },
} satisfies Prisma.messageWhereInput;

/** The same in SQL, for `message` under `alias`. */
export const notACarrier = (
  alias: "m" | "message" | "o" | "p" | "w",
): Prisma.Sql =>
  Prisma.sql`${Prisma.raw(alias)}.content_type NOT IN ('reaction', 'revoke')`;

/** What a `message.status` of a reaction we send adds: its `outboxId` names
 *  no message that can be read. */
export const carrierStatus = (
  contentType: string,
): { messageType?: typeof REACTION_CARRIER_TYPE } =>
  contentType === REACTION_CARRIER_TYPE
    ? { messageType: REACTION_CARRIER_TYPE }
    : {};
