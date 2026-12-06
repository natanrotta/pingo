import { Prisma } from "@generated/prisma/client";
import { logger } from "@core/http/logger";
import { linkWhatsAppChat, releaseDeletedChats } from "./chat-contact";

/** A person (a LID or a phone JID) or a group: what has a chat. A status
 *  update, a broadcast list, a newsletter or a bot has no contact, and a
 *  person chat must have one by the commit (`chat_person_contact`). */
const CONVERSATION_JID = /^[^@\s]+@(lid|s\.whatsapp\.net|g\.us)$/;

/** How a chat opened by the API takes its place in the inbox. */
export type ChatPlace =
  /** A send: it moves up to `at`, as its message will. */
  | { place: "move-up"; at: Date }
  /** "Nova conversa": nothing was said, so it keeps its place, and a chat with
   *  no message has none (`last_message_at` NULL): the inbox lists it only
   *  once a first message comes. The dashboard opens it by its id. */
  | { place: "keep" };

/**
 * The chat of a WhatsApp (QR code) device with this JID, found or created. A
 * user starts or goes on with the conversation here, so a deleted chat of
 * these keys gives them up first (`releaseDeletedChats`): deleting is final,
 * and this one is a new chat, of a new contact when the person's was deleted.
 * A send needs it, a group's too: its message
 * is a row from the moment it is accepted. The connector owns every other
 * write of a WhatsApp chat (`upsertChat`, same conflict key): when the message
 * is sent it completes this row (its LID through `mergePhoneChat`). A person
 * chat gets its contact here too, from its JID and `phone`, which the chat does
 * not keep (`linkWhatsAppChat`). A chat that is new is told to the
 * dashboard here: `chat_live` only hears updates.
 *
 * Null when the device is not a WhatsApp one of a QR code (any more), or the
 * JID is of no conversation (`CONVERSATION_JID`: dropped, logged by ids).
 */
export async function openWhatsAppChat(
  tx: Prisma.TransactionClient,
  {
    deviceId,
    jid,
    phone,
    ...where
  }: {
    deviceId: string;
    jid: string;
    phone: string | null;
  } & ChatPlace,
): Promise<string | null> {
  // The JID says it: a group's is `@g.us`.
  const isGroup = jid.endsWith("@g.us");
  if (!CONVERSATION_JID.test(jid)) {
    logger.debug({ deviceId }, "no chat for a JID of no conversation");
    return null;
  }
  const at = where.place === "move-up" ? where.at : null;
  // The person's identity keys before any row (`lock_whatsapp_person`).
  if (!isGroup) {
    await tx.$executeRaw`SELECT lock_whatsapp_person(${deviceId}, ${jid}, ${phone})`;
  }
  await releaseDeletedChats(tx, deviceId, { jid, phone });
  const [row] = await tx.$queryRaw<{ id: string; account_id: string }[]>`
    INSERT INTO chat
      (account_id, device_id, jid, is_group, last_message_at, updated_at)
    SELECT d.account_id, d.id, ${jid}, ${isGroup}, ${at}::timestamp, now()
    FROM device d
    WHERE d.id = ${deviceId} AND d.type = 'WHATSAPP'
    ON CONFLICT (device_id, jid) DO UPDATE SET
      last_message_at = GREATEST(chat.last_message_at, EXCLUDED.last_message_at),
      updated_at = now()
    RETURNING id, account_id`;
  if (!row) return null;
  // A phone JID of a person whose LID chat this device has: that one stays.
  const chatId = isGroup
    ? row.id
    : await linkWhatsAppChat(tx, row.id, { phone });
  await tx.$executeRaw`
    SELECT live_event(${row.account_id}, 'chat.updated', ${deviceId}, ${chatId}, NULL)`;
  return chatId;
}
