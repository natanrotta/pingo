import { personChat } from "@core/database/chat-contact";
import type { Prisma } from "@generated/prisma/client";
import type { OfficialTarget } from "@modules/whatsapp-official/domain/repository/official-accounts-repository.interface";
import type { OfficialIdentity } from "@modules/whatsapp-official/domain/repository/official-inbox-repository.interface";
import { NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

type Tx = Prisma.TransactionClient;

interface Hints {
  /** When the person was like this. */
  seenAt?: Date;
  /** The id the person had before: that contact is theirs too. */
  previousBsuid?: string;
  /** A chat that is known to be this person's (a send of ours): it is looked
   *  at after the BSUID's chat. */
  knownChatId?: string;
  /** What the person sends (`personChat`). */
  inbound?: boolean;
}

/*
 * Every transaction that changes an official chat, its messages or its place in
 * the queue locks, in this order: the identities (`person_chat`), the chats
 * (by id), the messages, and the event stream. Any other order can deadlock
 * with these.
 */

/**
 * The live chat of a person, locked, with its contact (`personChat`): found
 * through the contact of the BSUID (else of the previous one, else the chat a
 * send knew, else of the phone), created when there is none. Two contacts the
 * identifiers show to be one merge, and so do their chats (the one found
 * stays): one known only by phone (we wrote first), and one by BSUID (they
 * wrote, without showing their phone). A phone that shows up with another
 * BSUID belongs to somebody else now: it moves to them
 * (`resolve_chat_contact`).
 *
 * A late message brings back neither the name nor a phone that may belong to
 * somebody else by now, nor joins the contact of a previous BSUID: it only
 * tells a phone when the person had none.
 * Only live chats: what a person sends to a deleted one is dropped before
 * (`isInboundDropped`, and `inbound` catches a delete since).
 */
export async function resolveChat(
  tx: Tx,
  { deviceId }: OfficialTarget,
  identity: OfficialIdentity,
  { seenAt, previousBsuid, knownChatId, inbound = false }: Hints = {},
): Promise<string> {
  const { bsuid } = identity;
  const isLate =
    seenAt !== undefined &&
    bsuid !== null &&
    (await isLateFor(tx, deviceId, bsuid, seenAt));
  const found = await personChat(tx, deviceId, {
    bsuid,
    ...(isLate
      ? {}
      : {
          phone: identity.phone,
          name: identity.name ?? null,
          previousBsuid: previousBsuid ?? null,
        }),
    knownChatId: knownChatId ?? null,
    inbound,
  });
  if (!found) {
    throw new NotFoundError(
      "Chat not found",
      undefined,
      ErrorCodes.CHAT_NOT_FOUND,
    );
  }
  return found.chatId;
}

/** Whether the person's chat heard from them after `seenAt`, and already
 *  knows a phone of theirs. */
async function isLateFor(
  tx: Tx,
  deviceId: string,
  bsuid: string,
  seenAt: Date,
): Promise<boolean> {
  const [row] = await tx.$queryRaw<{ late: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM device_whatsapp_official o
      JOIN messaging_identity b ON b.scope = o.official_account_id
        AND b.channel = 'WHATSAPP_CLOUD' AND b.identifier_type = 'BSUID'
        AND b.external_id = ${bsuid}
      JOIN chat c ON c.contact_id = b.contact_id AND c.device_id = o.device_id
        AND c.deleted_at IS NULL AND c.last_inbound_at > ${seenAt}
      JOIN messaging_identity p ON p.contact_id = b.contact_id
        AND p.channel = 'WHATSAPP_CLOUD' AND p.identifier_type = 'PHONE'
      WHERE o.device_id = ${deviceId}) AS late`;
  return row?.late ?? false;
}

/** Locks the chat of a message and returns it. Null when the message is gone. */
export async function lockChatOf(
  tx: Tx,
  deviceId: string,
  messageId: string,
): Promise<string | null> {
  // A merge can move the message while this waits for the old chat, which is
  // then gone: the second look finds the new one.
  for (let attempt = 0; attempt < 3; attempt++) {
    const [row] = await tx.$queryRaw<{ id: string }[]>`
      SELECT c.id FROM chat c
      WHERE c.device_id = ${deviceId}
        AND c.id = (SELECT chat_id FROM message WHERE id = ${messageId})
      FOR UPDATE OF c`;
    if (!row) continue;
    const message = await tx.message.findUnique({
      where: { id: messageId },
      select: { chat_id: true },
    });
    if (message?.chat_id === row.id) return row.id;
  }
  return null;
}

/** Locks a live chat to send to; false when it is gone or deleted. */
export async function lockChat(
  tx: Tx,
  deviceId: string,
  chatId: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<unknown[]>`
    SELECT 1 FROM chat
    WHERE id = ${chatId} AND device_id = ${deviceId}
      AND type = 'WHATSAPP_OFFICIAL' AND deleted_at IS NULL
    FOR UPDATE`;
  return rows.length > 0;
}

/**
 * Meta says that the window is closed, and Meta is right. Not if the person
 * wrote after we asked: that opened it again.
 */
export async function closeWindow(
  tx: Tx,
  chatId: string,
  askedAt: Date,
): Promise<void> {
  await tx.$executeRaw`
    UPDATE chat SET close_window_at = ${askedAt}
    WHERE id = ${chatId}
      AND close_window_at > ${askedAt}
      AND close_window_at - interval '24 hours' <= ${askedAt}`;
}
