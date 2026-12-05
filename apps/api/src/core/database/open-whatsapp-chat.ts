import { Prisma } from "@generated/prisma/client";
import { linkChatContact, releaseDeletedChats } from "./chat-contact";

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
 * is sent it completes this row (its name, its LID through `mergePhoneChat`).
 * A person chat gets its contact here too. A chat that is new is told to the
 * dashboard here: `chat_live` only hears updates.
 *
 * Null when the device is not a WhatsApp one of a QR code (any more).
 */
export async function openWhatsAppChat(
  tx: Prisma.TransactionClient,
  {
    deviceId,
    jid,
    phone,
    isGroup = false,
    ...where
  }: {
    deviceId: string;
    jid: string;
    phone: string | null;
    isGroup?: boolean;
  } & ChatPlace,
): Promise<string | null> {
  const at = where.place === "move-up" ? where.at : null;
  await releaseDeletedChats(tx, deviceId, { jid, phone });
  const [row] = await tx.$queryRaw<{ id: string; account_id: string }[]>`
    INSERT INTO chat
      (account_id, device_id, jid, phone, is_group, last_message_at, updated_at)
    SELECT d.account_id, d.id, ${jid}, ${phone}, ${isGroup}, ${at}::timestamp, now()
    FROM device d
    WHERE d.id = ${deviceId} AND d.type = 'WHATSAPP'
    ON CONFLICT (device_id, jid) DO UPDATE SET
      phone = COALESCE(chat.phone, EXCLUDED.phone),
      last_message_at = GREATEST(chat.last_message_at, EXCLUDED.last_message_at),
      updated_at = now()
    RETURNING id, account_id`;
  if (!row) return null;
  // A phone JID of a person whose LID chat this device has: that one stays.
  const chatId = isGroup ? row.id : await linkChatContact(tx, row.id);
  await tx.$executeRaw`
    SELECT live_event(${row.account_id}, 'chat.updated', ${deviceId}, ${chatId}, NULL)`;
  return chatId;
}
