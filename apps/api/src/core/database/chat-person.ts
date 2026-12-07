import type { AvatarRef, DeviceType } from "@pingo/shared-types";
import type { Prisma } from "@generated/prisma/client";

type Db = Prisma.TransactionClient;
type Channel = "WHATSAPP_WEB" | "WHATSAPP_CLOUD" | "INSTAGRAM";

/** The channel of a chat's identities (SQL: `chat_channel`). */
export const CHAT_CHANNEL: Record<DeviceType, Channel> = {
  WHATSAPP: "WHATSAPP_WEB",
  WHATSAPP_OFFICIAL: "WHATSAPP_CLOUD",
  INSTAGRAM: "INSTAGRAM",
};

/**
 * What a read needs to say who a chat is with: the person's contact and its
 * identities (the chat has no identity columns of its own: the guard
 * `chat-identity-reads.spec.ts`). A group's name and photo are nobody's
 * contact and stay on the chat: `personOf` reads those two only for a group.
 */
export const CHAT_PERSON = {
  type: true,
  device_id: true,
  is_group: true,
  name: true,
  avatar_key: true,
  avatar_checked_at: true,
  contact: {
    select: {
      id: true,
      name: true,
      avatar_key: true,
      avatar_checked_at: true,
      avatar_ref: true,
      identities: {
        where: {
          identifier_type: { in: ["PHONE", "IG_USERNAME", "IGSID", "BSUID"] },
        },
        select: {
          channel: true,
          identifier_type: true,
          scope: true,
          external_id: true,
        },
        // The newest first: what the channel said last (`resolve_chat_contact`
        // touches an identity said again).
        orderBy: [{ updated_at: "desc" }, { id: "desc" }],
      },
    },
  },
  // The scope of a BSUID: Meta gives one per business.
  device: { select: { official: { select: { official_account_id: true } } } },
} as const satisfies Prisma.chatSelect;

export type ChatPersonRow = Prisma.chatGetPayload<{
  select: typeof CHAT_PERSON;
}>;

export interface ChatPerson {
  /** Null for a group, and for a person chat not linked yet. */
  contactId: string | null;
  name: string | null;
  /** Digits: the newest phone the chat's channel gave for the person. */
  phone: string | null;
  /** Instagram: the newest username. */
  username: string | null;
  /** Instagram: the person for this device. */
  igsid: string | null;
  /** Official: the person for this device's official account. */
  bsuid: string | null;
  /** Of the person's contact, or of the group. */
  avatarKey: string | null;
  avatarCheckedAt: Date | null;
  /** The contact's illustration; null for a group and without a contact. */
  avatarRef: AvatarRef | null;
}

export function personOf(row: ChatPersonRow): ChatPerson {
  if (row.is_group) {
    return {
      contactId: null,
      name: row.name,
      phone: null,
      username: null,
      igsid: null,
      bsuid: null,
      avatarKey: row.avatar_key,
      avatarCheckedAt: row.avatar_checked_at,
      avatarRef: null,
    };
  }
  const contact = row.contact;
  const channel = CHAT_CHANNEL[row.type];
  const identity = (type: string, scope?: string | null): string | null =>
    contact?.identities.find(
      (found) =>
        found.channel === channel &&
        found.identifier_type === type &&
        (scope === undefined || found.scope === scope),
    )?.external_id ?? null;
  const officialAccount = row.device.official?.official_account_id ?? null;
  return {
    contactId: contact?.id ?? null,
    // A contact of a channel that gave nothing to call it by has no name.
    name: contact?.name || null,
    phone: identity("PHONE"),
    username: identity("IG_USERNAME"),
    igsid: identity("IGSID", row.device_id),
    bsuid: officialAccount === null ? null : identity("BSUID", officialAccount),
    avatarKey: contact?.avatar_key ?? null,
    avatarCheckedAt: contact?.avatar_checked_at ?? null,
    // The CHECK keeps it in the range.
    avatarRef: (contact?.avatar_ref as AvatarRef | undefined) ?? null,
  };
}

/** The person of one chat, in a transaction of its writer; null when the chat
 *  is gone. */
export async function findChatPerson(
  db: Db,
  chatId: string,
): Promise<ChatPerson | null> {
  const row = await db.chat.findUnique({
    where: { id: chatId },
    select: CHAT_PERSON,
  });
  return row && personOf(row);
}
