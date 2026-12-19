/**
 * Two types of row of `message` are never a message of the chat. A `reaction`
 * row is one reaction, of either direction: one that arrived, or the send of
 * one of ours (any channel), which goes through the send queue like a message
 * and counts once the channel takes it. What a message shows is the newest
 * row of each person (`core/database/save-message-reaction`). A `revoke` row
 * only carries the send of a delete for everyone (QR code), and shows on the
 * deleted message. Every read of `message` that shows, counts or tells one
 * leaves both out with these (the triggers of
 * `20261218100000_message_is_the_send_queue` do the same).
 */
export const REACTION_CARRIER_TYPE = "reaction" as const;
export const REVOKE_CARRIER_TYPE = "revoke" as const;

export const CARRIER_TYPES = [
  REACTION_CARRIER_TYPE,
  REVOKE_CARRIER_TYPE,
] as const;

export const isCarrier = (contentType: string): boolean =>
  (CARRIER_TYPES as readonly string[]).includes(contentType);

/** The type of a message that is shown, counted or told: never the one of a
 *  delete's carrier, which no read returns. */
export const shownType = <T extends string>(
  contentType: T,
): Exclude<T, typeof REVOKE_CARRIER_TYPE> =>
  contentType as Exclude<T, typeof REVOKE_CARRIER_TYPE>;
