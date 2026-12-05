import type { Prisma } from "@generated/prisma/client";

/**
 * Links a person chat to its contact, from the identity columns its writer just
 * wrote (`link_chat_contact`, in the migration `chat_contact`): the contact is
 * found, created or merged. Call it after every write of a person chat's
 * identity, in that transaction (`inTransaction`: it can deadlock with a
 * merge), with the chat locked. The connector runs the same function.
 *
 * Returns the chat to go on with: when another chat of the device turns out to
 * be the same person, the two become one, and the one that stays is the one
 * with the channel's own key (`kept_chat`), which may be the other. A group's
 * chat is returned as it is.
 *
 * `previousBsuid`: Meta's notice that the person's BSUID changed. `revive`:
 * false when nobody talked (the history, the link of the existing chats), so a
 * contact the user deleted stays deleted.
 */
export async function linkChatContact(
  tx: Prisma.TransactionClient,
  chatId: string,
  options: { previousBsuid?: string | null; revive?: boolean } = {},
): Promise<string> {
  return (await resolveChatContact(tx, chatId, options)).chatId;
}

/** `linkChatContact`, with the contact too: null when the chat has nothing to
 *  resolve (a group, no identifier, an official number with no account). */
export async function resolveChatContact(
  tx: Prisma.TransactionClient,
  chatId: string,
  {
    previousBsuid = null,
    revive = true,
  }: { previousBsuid?: string | null; revive?: boolean } = {},
): Promise<{ chatId: string; contactId: string | null }> {
  const [row] = await tx.$queryRaw<
    { linked_contact_id: string | null; linked_chat_id: string | null }[]
  >`
    SELECT linked_contact_id, linked_chat_id
    FROM link_chat_contact(${chatId}, ${previousBsuid}, ${revive})`;
  return {
    chatId: row?.linked_chat_id ?? chatId,
    contactId: row?.linked_contact_id ?? null,
  };
}
