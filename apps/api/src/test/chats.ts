import {
  linkWhatsAppChat,
  personChat,
  type PersonChatKeys,
} from "@core/database/chat-contact";
import { findChatPerson, type ChatPerson } from "@core/database/chat-person";
import { prisma } from "@core/database/prisma/prisma-client";
import { inTransaction } from "@core/database/transaction";
import type { Prisma } from "@generated/prisma/client";

type ChatRow = Prisma.chatGetPayload<object>;
/** What a spec sets on the chat itself, besides who the person is. */
type ChatData = Omit<
  Prisma.chatUncheckedCreateInput,
  "account_id" | "device_id" | "type" | "jid" | "name" | "contact_id"
>;

/**
 * A WhatsApp (QR code) chat as its writer leaves it: written by its JID and,
 * for a person, linked to its contact from the LID / phone and the name the
 * channel gave (`linkWhatsAppChat`), in one transaction (a person chat has its
 * contact by the commit). Returns the chat that stays.
 */
export async function addWhatsAppChat(
  { accountId, deviceId }: { accountId: string; deviceId: string },
  jid: string,
  {
    phone = null,
    name = null,
    deleted_at = null,
    ...data
  }: ChatData & { phone?: string | null; name?: string | null } = {},
): Promise<ChatRow> {
  const isGroup = jid.endsWith("@g.us");
  return inTransaction(async (tx) => {
    // Deleted after it is linked, as a user deletes it.
    const chat = await tx.chat.create({
      data: {
        ...data,
        account_id: accountId,
        device_id: deviceId,
        jid,
        is_group: isGroup,
        ...(isGroup ? { name } : {}),
      },
    });
    const id = isGroup
      ? chat.id
      : await linkWhatsAppChat(tx, chat.id, { phone, name });
    return tx.chat.update({ where: { id }, data: { deleted_at } });
  });
}

/** An official or Instagram person chat, as its writer leaves it
 *  (`personChat`), with `data` set on it. */
export async function addPersonChat(
  deviceId: string,
  keys: PersonChatKeys,
  data: ChatData = {},
): Promise<ChatRow> {
  return inTransaction(async (tx) => {
    const found = await personChat(tx, deviceId, keys);
    if (!found) throw new Error("no person chat for these keys");
    return tx.chat.update({ where: { id: found.chatId }, data });
  });
}

/** Chats with who their person is (`findChatPerson`), for a spec that reads
 *  the phone, the channel's ids or the name the way the API does. */
export async function withPerson<T extends { id: string }>(
  chats: T[],
): Promise<
  (T & Omit<ChatPerson, "avatarKey" | "avatarCheckedAt" | "avatarRef">)[]
> {
  return Promise.all(
    chats.map(async (chat) => {
      const person = await findChatPerson(prisma, chat.id);
      return {
        ...chat,
        contactId: person?.contactId ?? null,
        name: person?.name ?? null,
        phone: person?.phone ?? null,
        username: person?.username ?? null,
        igsid: person?.igsid ?? null,
        bsuid: person?.bsuid ?? null,
      };
    }),
  );
}
