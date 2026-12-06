import type { Prisma } from "@generated/prisma/client";
import { logger } from "@core/http/logger";
import { sqlStateOf } from "./prisma/prisma-error-mapper";

/**
 * Links a WhatsApp (QR code) person chat, found by its JID, to its contact
 * (`link_whatsapp_chat`, SQL): the LID of its JID and the phone the writer
 * knows (else the phone JID's) find, create or merge it (`resolve_chat_contact`).
 * Call it in the transaction that wrote the chat (`inTransaction`: it can
 * deadlock with a merge), with the chat locked: a person chat has its contact
 * by the commit (`chat_person_contact`). The connector runs the same function.
 *
 * Returns the chat to go on with: when another live chat of the device turns
 * out to be the same person, the two become one, and the one that stays is the
 * one with the LID (`kept_chat`), which may be the other. A group's chat, or a
 * deleted one, is returned as it is.
 *
 * Deleting is final: a deleted contact is absent here, and the contact this
 * finds or creates takes its identities (a HANDOVER in `contact_merge`). Only a
 * conversation a user starts gets here for one: what the person sends to a
 * deleted contact or chat is dropped first (`isInboundDropped`).
 */
export async function linkWhatsAppChat(
  tx: Prisma.TransactionClient,
  chatId: string,
  {
    phone = null,
    name = null,
  }: { phone?: string | null; name?: string | null },
): Promise<string> {
  const [row] = await tx.$queryRaw<{ linked_chat_id: string | null }[]>`
    SELECT linked_chat_id FROM link_whatsapp_chat(${chatId}, ${phone}, ${name})`;
  return row?.linked_chat_id ?? chatId;
}

/** Who an official or Instagram message is from, and what is known about it. */
export interface PersonChatKeys {
  phone?: string | null;
  bsuid?: string | null;
  igsid?: string | null;
  username?: string | null;
  /** The name the channel gave: the contact's while it is the channel's. */
  name?: string | null;
  /** Meta's notice that the person's BSUID changed. */
  previousBsuid?: string | null;
  /** A chat known to be this person's (a send's), looked at after the
   *  BSUID's. */
  knownChatId?: string | null;
  /** What the person sends: a delete committed after the drop check is a
   *  refusal (`isDeletedChatRefusal`), never a new chat. */
  inbound?: boolean;
}

/**
 * The live chat of a person of an official or Instagram device, locked, with
 * its contact (`person_chat`, SQL): the chat of the contact of the BSUID /
 * IGSID, else of the previous BSUID, else `knownChatId`, else of the phone /
 * username; created when there is none. What the identifiers show to be one
 * person merges (`merge_contacts`: their chats of a device become one, the
 * chat found staying). Null when the device cannot have one (gone, or an
 * official number with no official account), or no identifier was given.
 * Call it in `inTransaction`.
 */
export async function personChat(
  tx: Prisma.TransactionClient,
  deviceId: string,
  keys: PersonChatKeys,
): Promise<{ chatId: string; contactId: string } | null> {
  const [row] = await tx.$queryRaw<
    { linked_chat_id: string | null; linked_contact_id: string | null }[]
  >`
    SELECT linked_chat_id, linked_contact_id FROM person_chat(
      ${deviceId}, ${keys.phone ?? null}, ${keys.bsuid ?? null},
      ${keys.igsid ?? null}, ${keys.username ?? null}, ${keys.name ?? null},
      ${keys.previousBsuid ?? null}, ${keys.knownChatId ?? null},
      ${keys.inbound ?? false})`;
  if (!row?.linked_chat_id || !row.linked_contact_id) return null;
  return { chatId: row.linked_chat_id, contactId: row.linked_contact_id };
}

/** How a channel names the person of a message: the keys of the chat its
 *  writer would write, and the identifiers it resolves. */
export interface PersonKeys {
  /** WhatsApp: the chat's JID (a LID, a phone JID, a group). */
  jid?: string | null;
  /** WhatsApp: the user of a LID JID, as its identity stores it. */
  lid?: string | null;
  /** Digits. */
  phone?: string | null;
  bsuid?: string | null;
  igsid?: string | null;
  username?: string | null;
}

/**
 * Whether what the person sends must be dropped, before anything of it is
 * stored: it is for a chat, or a contact, that was deleted (`inbound_dropped`,
 * SQL). Deleting is final, so nothing of it is kept: no message, no event, no
 * change of the chat. A drop is logged at debug, by ids only. It blocks only
 * while no live contact holds the person: once one does (imported or created
 * again with the phone), the message is kept, and the deleted WhatsApp chats
 * of the person give their JID up so the writer makes a new chat. A delete that
 * commits after this check is caught at the insert (`isDeletedChatRefusal`).
 */
export async function isInboundDropped(
  tx: Prisma.TransactionClient,
  deviceId: string,
  keys: PersonKeys,
  waMessageId: string | null = null,
): Promise<boolean> {
  const [row] = await tx.$queryRaw<{ dropped: boolean }[]>`
    SELECT inbound_dropped(${deviceId}, ${keys.jid ?? null}, ${keys.lid ?? null},
      ${keys.phone ?? null}, ${keys.bsuid ?? null}, ${keys.igsid ?? null},
      ${keys.username ?? null}) AS dropped`;
  const dropped = row?.dropped ?? false;
  if (dropped) {
    logger.debug(
      { deviceId, waMessageId },
      "dropped what came for a deleted chat or contact",
    );
  }
  return dropped;
}

/** The text of `message_live_chat`, and of `DeletedChatRefusal`. */
const REFUSAL_MESSAGE = "message for a deleted chat";
/** The SQLSTATE of `message_live_chat`: a message for a deleted chat. */
const DELETED_CHAT_SQLSTATE = "PD001";

/**
 * The database refused a message for a deleted chat (`message_live_chat`,
 * SQLSTATE PD001): a delete committed between `isInboundDropped` and the
 * insert, or between a send's check and its row. Read by the SQLSTATE the
 * driver adapter reports, through any `cause`; the message is only a fallback.
 * An inbound writer takes it as a drop (its transaction was rolled back, and
 * nothing of the message is kept); an outbound one as a chat that is gone.
 */
export function isDeletedChatRefusal(cause: unknown): boolean {
  for (let error = cause, depth = 0; error && depth < 8; depth++) {
    if (error instanceof DeletedChatRefusal) return true;
    if (sqlStateOf(error) === DELETED_CHAT_SQLSTATE) return true;
    const { message, cause: next } = error as {
      message?: unknown;
      cause?: unknown;
    };
    if (typeof message === "string" && message.includes(REFUSAL_MESSAGE)) {
      return true;
    }
    error = next;
  }
  return false;
}

/** A writer that finds, under its lock, that the chat it was going to write
 *  was deleted meanwhile: the same refusal as the database's. */
export class DeletedChatRefusal extends Error {
  constructor() {
    super(REFUSAL_MESSAGE);
    this.name = "DeletedChatRefusal";
  }
}

/** Notes a drop that the database decided (`isDeletedChatRefusal`). */
export function logRefusedDrop(
  deviceId: string,
  waMessageId: string | null,
): void {
  logger.debug(
    { deviceId, waMessageId },
    "dropped what came for a chat deleted meanwhile",
  );
}

/**
 * A user starts a conversation with a person on a WhatsApp (QR code) device:
 * the deleted chats of the device that are the person's give their JID up
 * (`release_deleted_chats`, SQL: its own JID, the phone JID, or because their
 * contact holds the LID or the phone), so the writer creates a new chat, and
 * its link a new contact when the person's was deleted. A JID is the only key
 * a chat has: an official or Instagram start finds live chats only
 * (`personChat`). Call it before the writer looks the chat up, in its
 * transaction.
 */
export async function releaseDeletedChats(
  tx: Prisma.TransactionClient,
  deviceId: string,
  keys: Pick<PersonKeys, "jid" | "phone">,
): Promise<void> {
  await tx.$executeRaw`
    SELECT release_deleted_chats(${deviceId}, ${keys.jid ?? null},
      ${keys.phone ?? null}, NULL, NULL, NULL)`;
}
