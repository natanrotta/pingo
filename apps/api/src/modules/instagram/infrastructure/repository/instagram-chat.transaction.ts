import { randomUUID } from "node:crypto";
import { recordChatActivity } from "@core/database/chat-activity";
import { personChat } from "@core/database/chat-contact";
import type { StoredContent, StoredMessageSource } from "@pingo/shared-types";
import type { Prisma } from "@generated/prisma/client";
import { parseJson } from "@shared/util/parse-json";
import type { InstagramTarget } from "@modules/instagram/domain/repository/instagram-accounts-repository.interface";

type Tx = Prisma.TransactionClient;

/*
 * Deleting is final: what a person sends to a deleted chat or contact is
 * dropped before any of these runs (`isInboundDropped`), so they find, merge
 * and create live chats only.
 *
 * A person's chat is the live chat of their contact (contacts, Etapa 4c): the
 * contact of the IGSID, else of the username, found or created by
 * `personChat`, which takes the identities' locks first. Every transaction
 * that changes an Instagram chat, its messages or its place in the queue
 * locks, in this order: the identities, the chat, the contact, the rows of
 * the queue, the messages, and the event stream. Any other order can deadlock
 * with these. Two chats of one person become one when their contacts merge
 * (`merge_contacts`): the chat of their comments joins the one of their
 * direct messages once that one learns the username.
 */

/** The live chat of a person, with its contact, created the first time. */
async function chatOf(
  tx: Tx,
  deviceId: string,
  keys: {
    igsid?: string | null;
    username?: string | null;
    name?: string | null;
  },
  inbound = false,
): Promise<string> {
  const found = await personChat(tx, deviceId, { ...keys, inbound });
  if (!found) throw new Error("An Instagram chat needs an IGSID or a username");
  return found.chatId;
}

/** Whether the person of the chat has no username yet. */
async function lacksUsername(tx: Tx, chatId: string): Promise<boolean> {
  const [row] = await tx.$queryRaw<{ lacks: boolean }[]>`
    SELECT NOT EXISTS (
      SELECT 1 FROM chat c JOIN messaging_identity i ON i.contact_id = c.contact_id
      WHERE c.id = ${chatId} AND i.channel = 'INSTAGRAM'
        AND i.identifier_type = 'IG_USERNAME') AS lacks`;
  return row?.lacks ?? true;
}

/** The chat of a person, locked, created when it is the first time. A chat
 *  with no username yet (new, or Meta did not answer before) needs the
 *  person's profile, even with a name: the username is what joins their
 *  comments and mentions to it. */
export async function resolveChat(
  tx: Tx,
  { deviceId }: Pick<InstagramTarget, "accountId" | "deviceId">,
  igsid: string,
  inbound = false,
): Promise<{ id: string; needsProfile: boolean }> {
  const id = await chatOf(tx, deviceId, { igsid }, inbound);
  return { id, needsProfile: await lacksUsername(tx, id) };
}

/** The live chat of a person, locked; null when there is none. */
export async function lockPersonChat(
  tx: Tx,
  deviceId: string,
  igsid: string,
): Promise<string | null> {
  const [row] = await tx.$queryRaw<{ id: string }[]>`
    SELECT c.id FROM chat c
    JOIN messaging_identity i ON i.contact_id = c.contact_id
      AND i.channel = 'INSTAGRAM' AND i.identifier_type = 'IGSID'
      AND i.scope = ${deviceId} AND i.external_id = ${igsid}
    WHERE c.device_id = ${deviceId} AND c.deleted_at IS NULL
    FOR UPDATE OF c`;
  return row?.id ?? null;
}

/** Locks a live chat to send to; false when it is gone or deleted. */
export async function lockChat(
  tx: Tx,
  deviceId: string,
  chatId: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<unknown[]>`
    SELECT 1 FROM chat
    WHERE id = ${chatId} AND device_id = ${deviceId} AND type = 'INSTAGRAM'
      AND deleted_at IS NULL
    FOR UPDATE`;
  return rows.length > 0;
}

/** Locks the chat of a message and returns it. Null when the message is gone,
 *  or its chat was deleted. */
export async function lockChatOf(
  tx: Tx,
  deviceId: string,
  messageId: string,
): Promise<string | null> {
  return lockFoundChat(tx, deviceId, async () => {
    const [row] = await tx.$queryRaw<{ chat_id: string }[]>`
      SELECT chat_id FROM message WHERE id = ${messageId}`;
    return row?.chat_id ?? null;
  });
}

/**
 * Locks the chat that `find` names, and returns it; null when `find` finds
 * none. A merge (a username chat joining a chat of direct messages) can move
 * what `find` looks at while this waits for the old chat, which is then gone:
 * it looks again, so the move is not taken for "gone". With the chat locked no
 * merge can move it any more, and a second look that agrees is final. A
 * deleted chat is none: what would be written to it (a send's result, an
 * answer) is not, as a delete is final.
 */
export async function lockFoundChat(
  tx: Tx,
  deviceId: string,
  find: () => Promise<string | null>,
): Promise<string | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const chatId = await find();
    if (chatId === null) return null;
    // A deleted chat is gone for this too (its row stays).
    const rows = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM chat
      WHERE id = ${chatId} AND device_id = ${deviceId} AND deleted_at IS NULL
      FOR UPDATE`;
    if (rows.length > 0 && (await find()) === chatId) return chatId;
  }
  return null;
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

/**
 * The chat of a person's direct messages, as `resolveChat`. When that chat
 * does not know their username yet (Meta did not give their profile: a token
 * without the Page, a limit), a comment of theirs may: Meta gives a comment's
 * author the same id as the direct messages. Then the person takes that
 * username, and the chat of their comments and mentions joins theirs.
 */
export async function resolvePersonChat(
  tx: Tx,
  target: Pick<InstagramTarget, "accountId" | "deviceId">,
  igsid: string,
  inbound = false,
): Promise<{ id: string; needsProfile: boolean }> {
  const { deviceId } = target;
  const chat = await resolveChat(tx, target, igsid, inbound);
  if (!chat.needsProfile) return chat;
  const commented = await usernameOfAuthor(tx, deviceId, igsid);
  if (commented === null) return chat;
  const id = await chatOf(
    tx,
    deviceId,
    { igsid, username: commented },
    inbound,
  );
  return { id, needsProfile: false };
}

/** The username of the newest comment of a person, by the id Meta gave its
 *  author. */
async function usernameOfAuthor(
  tx: Tx,
  deviceId: string,
  authorId: string,
): Promise<string | null> {
  const [row] = await tx.$queryRaw<{ content: string }[]>`
    SELECT content FROM message
    WHERE device_id = ${deviceId} AND sender_jid = ${authorId}
      AND type = 'INBOUND' AND content_type IN ('comment', 'mention')
      AND deleted_at IS NULL
    ORDER BY occurred_at DESC, id
    LIMIT 1`;
  return (
    parseJson<StoredContent>(row?.content ?? "{}")?.instagram?.post?.username ??
    null
  );
}

/**
 * The chat of whoever wrote a comment or a mention, locked. The one of their
 * direct messages when Meta gave the author the same id as there (it does, for
 * an Instagram-scoped id): the person takes the username, and the chat that
 * only had it joins. Else the chat of the username's contact, created the
 * first time.
 */
export async function resolveUsernameChat(
  tx: Tx,
  { deviceId }: Pick<InstagramTarget, "accountId" | "deviceId">,
  username: string,
  authorId: string | null = null,
  inbound = false,
): Promise<string> {
  if (authorId !== null && (await lockPersonChat(tx, deviceId, authorId))) {
    return chatOf(tx, deviceId, { igsid: authorId, username }, inbound);
  }
  return chatOf(tx, deviceId, { username }, inbound);
}

/**
 * A chat of direct messages learned the person's username: the chat of the
 * contact that only had that username (their comments and mentions) joins it,
 * when that contact has no other IGSID (`person_chat`). Returns the chat that
 * stays; nothing happens to a chat that is no live one of an IGSID.
 */
export async function adoptUsernameChat(
  tx: Tx,
  deviceId: string,
  chatId: string,
  username: string,
  name: string | null = null,
): Promise<string> {
  const [row] = await tx.$queryRaw<{ igsid: string }[]>`
    SELECT i.external_id AS igsid FROM chat c
    JOIN messaging_identity i ON i.contact_id = c.contact_id
      AND i.channel = 'INSTAGRAM' AND i.identifier_type = 'IGSID'
      AND i.scope = ${deviceId}
    WHERE c.id = ${chatId} AND c.device_id = ${deviceId} AND c.deleted_at IS NULL
    ORDER BY i.created_at DESC, i.id
    LIMIT 1
    FOR UPDATE OF c`;
  if (!row) return chatId;
  return chatOf(tx, deviceId, { igsid: row.igsid, username, name });
}

/** The id of a comment or a mention as a message of the chat. Meta's ids of
 *  direct messages never have a colon. */
export const postMessageId = (
  kind: "comment" | "mention",
  externalId: string,
): string => `${kind}:${externalId}`;

/**
 * A comment or a mention in the chat, locked by the caller. It moves the chat
 * up and is its newest message, but it is not a direct message: neither the
 * 24 h window nor `last_inbound_at` change. Ours (`source`) is a public answer:
 * when its echo came first, the second save says who posted it. Returns its id
 * and whether it is new. `created_at`: see `core/database/stored-at.ts`.
 */
export async function savePostMessage(
  tx: Tx,
  { accountId, deviceId }: Pick<InstagramTarget, "accountId" | "deviceId">,
  chatId: string,
  message: {
    /** Chosen by the caller when what it says names it. */
    id?: string;
    type: "comment" | "mention";
    waMessageId: string;
    content: StoredContent;
    /** The id Meta gave who wrote it, when it is not ours. */
    senderId?: string | null;
    /** The comment that one of ours answers. */
    replyToMessageId?: string | null;
    /** Null for one of the person's. */
    source: StoredMessageSource | null;
    sentByUserId: string | null;
    occurredAt: Date;
  },
): Promise<{ id: string; isNew: boolean }> {
  const isOurs = message.source !== null;
  const [saved] = await tx.$queryRaw<{ id: string; is_new: boolean }[]>`
    INSERT INTO message
      (id, account_id, device_id, chat_id, type, content_type, content,
       wa_message_id, sender_jid, reply_to_message_id, source, sent_by_user_id,
       status, occurred_at, created_at)
    VALUES
      (${message.id ?? randomUUID()}, ${accountId}, ${deviceId}, ${chatId},
       ${isOurs ? "OUTBOUND" : "INBOUND"}::message_direction,
       ${message.type}::message_content_type, ${JSON.stringify(message.content)},
       ${message.waMessageId}, ${message.senderId ?? null},
       ${message.replyToMessageId ?? null}, ${message.source}::message_source,
       ${message.sentByUserId}, ${isOurs ? "SERVER_ACK" : null}::message_status,
       ${message.occurredAt}, clock_timestamp())
    ON CONFLICT (chat_id, wa_message_id) DO UPDATE SET
      source = CASE WHEN EXCLUDED.source IS NULL OR EXCLUDED.source = 'phone'
        THEN message.source ELSE EXCLUDED.source END,
      sent_by_user_id = COALESCE(EXCLUDED.sent_by_user_id, message.sent_by_user_id)
    RETURNING id, (xmax = 0) AS is_new`;
  await tx.$executeRaw`
    UPDATE chat SET
      last_message_at = GREATEST(last_message_at, ${message.occurredAt}::timestamp)
    WHERE id = ${chatId}`;
  if (saved!.is_new) {
    await recordChatActivity(tx, {
      chatId,
      direction: isOurs ? "OUTBOUND" : "INBOUND",
      contentType: message.type,
      waMessageId: message.waMessageId,
      occurredAt: message.occurredAt,
    });
  }
  return { id: saved!.id, isNew: saved!.is_new };
}
