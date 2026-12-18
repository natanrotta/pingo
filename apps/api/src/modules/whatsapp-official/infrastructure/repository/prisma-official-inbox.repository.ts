import { lockInboundChannel } from "@core/database/account-features";
import { randomUUID } from "node:crypto";
import { injectable } from "tsyringe";
import { toMessageError } from "@modules/conversations/domain/value-object/message-error";
import { appendDeviceEvent } from "@core/database/append-device-event";
import { recordChatActivity } from "@core/database/chat-activity";
import {
  isDeletedChatRefusal,
  isInboundDropped,
  logRefusedDrop,
} from "@core/database/chat-contact";
import { findChatPerson } from "@core/database/chat-person";
import { carrierStatus, NOT_A_CARRIER } from "@core/database/reaction-carrier";
import { prisma } from "@core/database/prisma/prisma-client";
import { inTransaction } from "@core/database/transaction";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { saveMessageReaction } from "@core/database/save-message-reaction";
import type { Prisma } from "@generated/prisma/client";
import {
  canMoveStatus,
  STATUS_RANK,
} from "@modules/conversations/domain/value-object/status-order";
import type { OfficialTarget } from "@modules/whatsapp-official/domain/repository/official-accounts-repository.interface";
import type {
  IdentityChange,
  InboundMessage,
  InboundReaction,
  IOfficialInboxRepository,
  StatusUpdate,
} from "@modules/whatsapp-official/domain/repository/official-inbox-repository.interface";
import { parseJson } from "@shared/util/parse-json";
import {
  closeWindow,
  lockChatOf,
  resolveChat,
} from "./official-chat.transaction";

const WINDOW_MS = 24 * 60 * 60 * 1000;

/** Something of the person arrived: the chat moves up and, unless it was a
 *  notice, the 24 h window opens. Meta's time, so a late delivery never gives
 *  more than 24 h. GREATEST ignores the nulls, and makes the order irrelevant. */
async function touchChat(
  tx: Prisma.TransactionClient,
  chatId: string,
  occurredAt: Date,
  opensWindow: boolean,
): Promise<void> {
  const closesAt = opensWindow
    ? new Date(occurredAt.getTime() + WINDOW_MS)
    : null;
  const inboundAt = opensWindow ? occurredAt : null;
  await tx.$executeRaw`
    UPDATE chat SET
      last_message_at = GREATEST(last_message_at, ${occurredAt}::timestamp),
      last_inbound_at = GREATEST(last_inbound_at, ${inboundAt}::timestamp),
      close_window_at = GREATEST(close_window_at, ${closesAt}::timestamp)
    WHERE id = ${chatId}`;
}

/** The error for who is told about it. */
export const toErrorDTO = toMessageError;

@injectable()
export class PrismaOfficialInboxRepository implements IOfficialInboxRepository {
  async saveInbound(
    target: OfficialTarget,
    message: InboundMessage,
  ): Promise<void> {
    const { accountId, deviceId } = target;
    const { error, occurredAt } = message;
    const content = JSON.stringify(message.content);
    const raw = JSON.stringify(message.raw);
    try {
      await inTransaction(async (tx) => {
        if (!(await lockInboundChannel(tx, deviceId, "WHATSAPP_OFFICIAL")))
          return;
        // For a deleted chat or contact: nothing of it is kept.
        const isDropped = await isInboundDropped(
          tx,
          deviceId,
          message.from,
          message.waMessageId,
        );
        if (isDropped) return;
        const chatId = await resolveChat(tx, target, message.from, {
          seenAt: occurredAt,
          inbound: true,
        });
        // The chat is locked. `created_at`: see `core/database/stored-at.ts`.
        const [saved] = await tx.$queryRaw<{ id: string; chat_id: string }[]>`
          INSERT INTO message
            (id, account_id, device_id, chat_id, type, content_type,
             content, raw, has_media, media_mime_type, media_status,
             wa_message_id, sender_name, reply_to_message_id, is_forwarded,
             occurred_at, error_code, error_reason, error_details, created_at)
          VALUES
            (${randomUUID()}, ${accountId}, ${deviceId}, ${chatId}, 'INBOUND',
             ${message.type}::message_content_type, ${content}, ${raw},
             ${message.media !== null}, ${message.media?.mimeType ?? null},
             -- The media-store job copies the file from Meta.
             ${message.media === null ? null : "PENDING"}::media_status,
             ${message.waMessageId}, ${message.from.name ?? null},
             (SELECT id FROM message
              WHERE chat_id = ${chatId}
                AND wa_message_id = ${message.replyToWaMessageId}),
             ${message.isForwarded}, ${occurredAt},
             ${error?.code ?? null}, ${error?.reason ?? null},
             ${error?.details ?? null}, clock_timestamp())
          ON CONFLICT (chat_id, wa_message_id) DO NOTHING
          RETURNING id, chat_id`;
        // Meta sent it again: whatever it changed, it already did.
        if (!saved) return;

        await touchChat(tx, saved.chat_id, occurredAt, message.opensWindow);
        await recordChatActivity(tx, {
          chatId: saved.chat_id,
          direction: "INBOUND",
          contentType: message.type,
          waMessageId: message.waMessageId,
          occurredAt,
        });
        await appendDeviceEvent(tx, deviceId, "message.received", {
          messageId: saved.id,
          chatId: saved.chat_id,
          chatJid: null,
          messageType: message.type,
        });
      });
    } catch (cause) {
      if (isDeletedChatRefusal(cause)) {
        logRefusedDrop(deviceId, message.waMessageId);
        return;
      }
      throw mapPrismaError(cause);
    }
  }

  async saveReaction(
    target: OfficialTarget,
    reaction: InboundReaction,
  ): Promise<void> {
    const { from, occurredAt } = reaction;
    try {
      await inTransaction(async (tx) => {
        if (
          !(await lockInboundChannel(tx, target.deviceId, "WHATSAPP_OFFICIAL"))
        )
          return;
        const isDropped = await isInboundDropped(
          tx,
          target.deviceId,
          from,
          reaction.waMessageId,
        );
        if (isDropped) return;
        const chatId = await resolveChat(tx, target, from, {
          seenAt: occurredAt,
          inbound: true,
        });
        // As before it stopped being a message: it is something the person did,
        // so it opens the window and moves the chat up, but it is no preview.
        await touchChat(tx, chatId, occurredAt, true);
        // A row of its own, never a message of the chat: what its target shows
        // is the newest one of the person.
        await saveMessageReaction(tx, {
          accountId: target.accountId,
          deviceId: target.deviceId,
          chatId,
          chatJid: null,
          waMessageId: reaction.waMessageId,
          targetWaMessageId: reaction.targetWaMessageId,
          fromMe: false,
          sender: from.bsuid ?? from.phone,
          senderName: from.name ?? null,
          emoji: reaction.emoji,
          occurredAt,
        });
      });
    } catch (cause) {
      if (isDeletedChatRefusal(cause)) {
        logRefusedDrop(target.deviceId, reaction.waMessageId);
        return;
      }
      throw mapPrismaError(cause);
    }
  }

  async applyStatus(deviceId: string, update: StatusUpdate): Promise<boolean> {
    const { status: to, occurredAt, error } = update;
    try {
      return await inTransaction(async (tx) => {
        if (!(await lockInboundChannel(tx, deviceId, "WHATSAPP_OFFICIAL")))
          return false;
        const found = await this.findSent(tx, deviceId, update);
        if (!found) return false;
        // Only Meta knows the id of somebody we wrote to first.
        const chatId = update.to
          ? await this.linkRecipient(tx, deviceId, found.id, update)
          : await lockChatOf(tx, deviceId, found.id);
        const row = chatId
          ? await tx.message.findUnique({ where: { id: found.id } })
          : null;
        if (!chatId || !row) return false;

        const from = row.status ?? "PENDING";
        const isNew = canMoveStatus(from, to);
        const rank = STATUS_RANK[to];
        await tx.message.update({
          where: { id: row.id },
          data: {
            wa_message_id: row.wa_message_id ?? update.waMessageId,
            // A read one was delivered, even if Meta does not say so.
            ...(rank >= STATUS_RANK.DELIVERY_ACK && {
              delivered_at: row.delivered_at ?? occurredAt,
            }),
            ...(rank >= STATUS_RANK.READ && {
              read_at: row.read_at ?? occurredAt,
            }),
            ...(rank >= STATUS_RANK.PLAYED && {
              played_at: row.played_at ?? occurredAt,
            }),
            ...(update.pricing && {
              pricing_category: update.pricing.category,
              pricing_type: update.pricing.type,
            }),
            ...(isNew && {
              status: to,
              failed_at: to === "FAILED" ? occurredAt : null,
              error_code: error?.code ?? null,
              error_reason: error?.reason ?? null,
              error_details: error?.details ?? null,
            }),
          },
        });
        if (!isNew) return true;
        if (error?.reason === "window_closed") {
          await closeWindow(tx, chatId, occurredAt);
        }
        await appendDeviceEvent(tx, deviceId, "message.status", {
          outboxId: row.id,
          status: to,
          ...(error && { reason: error.reason, error: toErrorDTO(error) }),
          ...carrierStatus(row.content_type),
        });
        return true;
      });
    } catch (cause) {
      throw mapPrismaError(cause);
    }
  }

  async changeIdentity(
    deviceId: string,
    { previousBsuid, current }: IdentityChange,
  ): Promise<boolean> {
    try {
      return await inTransaction(async (tx) => {
        if (!(await lockInboundChannel(tx, deviceId, "WHATSAPP_OFFICIAL")))
          return false;
        // The keys `person_chat` takes, before anything is read: what is
        // captured below (the chats, the old phones) cannot change under it.
        const digits = current.phone?.replace(/\D/g, "") || null;
        await tx.$executeRaw`
          SELECT lock_person_keys(d.account_id, 'WHATSAPP_CLOUD', 'BSUID',
            o.official_account_id, ${current.bsuid}, ${previousBsuid}, 'PHONE',
            ${digits}, ${digits})
          FROM device d JOIN device_whatsapp_official o ON o.device_id = d.id
          WHERE d.id = ${deviceId}`;
        const known = await chatOfBsuid(tx, deviceId, previousBsuid);
        // Deleting is final: the person of a deleted chat is nobody's now,
        // and a deleted chat keeps the new id (what comes with it is
        // dropped): the live one keeps the old.
        if (known?.deleted) return true;
        const renamed = current.bsuid
          ? await chatOfBsuid(tx, deviceId, current.bsuid)
          : null;
        if (renamed?.deleted) return true;
        // Already applied, or else the notice of the change before this one
        // may still be on its way.
        if (!known) return renamed !== null;
        // The phones Meta gave for the old BSUID's person, before the change
        // can merge in a contact with others.
        const oldPhones = await tx.$queryRaw<{ id: string }[]>`
          SELECT i.id FROM messaging_identity i JOIN chat c
            ON c.id = ${known.id} AND i.contact_id = c.contact_id
          WHERE i.channel = 'WHATSAPP_CLOUD' AND i.identifier_type = 'PHONE'`;
        const chatId = await resolveChat(
          tx,
          { accountId: known.account_id, deviceId },
          current,
          { previousBsuid },
        );
        // A new number that is not shared: the old one Meta gave is not
        // theirs any more. Only those: never the phone a person typed on the
        // contact (`contact.phone_id`), nor one a merge brought.
        if (renamed === null && current.phone === null && oldPhones.length) {
          await tx.$executeRaw`
            DELETE FROM messaging_identity i
            USING chat c JOIN contact ct ON ct.id = c.contact_id
            WHERE c.id = ${chatId} AND i.contact_id = ct.id
              AND i.id = ANY(${oldPhones.map(({ id }) => id)}::text[])
              AND NOT EXISTS (
                SELECT 1 FROM phone p
                WHERE p.id = ct.phone_id AND p.e164 = '+' || i.external_id)`;
        }
        return true;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findLastUnread(
    deviceId: string,
    chatId: string,
  ): Promise<{ waMessageId: string; occurredAt: Date } | null> {
    try {
      const row = await prisma.message.findFirst({
        where: {
          chat_id: chatId,
          device_id: deviceId,
          type: "INBOUND",
          read_at: null,
          // A reaction is nothing to read.
          ...NOT_A_CARRIER,
        },
        orderBy: [{ occurred_at: "desc" }, { id: "desc" }],
        select: { wa_message_id: true, occurred_at: true },
      });
      return row?.wa_message_id
        ? { waMessageId: row.wa_message_id, occurredAt: row.occurred_at }
        : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async markRead(
    deviceId: string,
    chatId: string,
    until: Date,
    now: Date,
  ): Promise<number> {
    try {
      return await inTransaction(async (tx) => {
        // The trigger changes the chat for each message: first the chat.
        await tx.$executeRaw`SELECT 1 FROM chat
          WHERE id = ${chatId} AND device_id = ${deviceId} FOR UPDATE`;
        const { count } = await tx.message.updateMany({
          where: {
            device_id: deviceId,
            chat_id: chatId,
            type: "INBOUND",
            read_at: null,
            ...NOT_A_CARRIER,
            occurred_at: { lte: until },
          },
          data: { read_at: now },
        });
        return count;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findRaw(deviceId: string, messageId: string): Promise<unknown> {
    try {
      const row = await prisma.message.findFirst({
        where: {
          id: messageId,
          device_id: deviceId,
          chat: { type: "WHATSAPP_OFFICIAL" },
        },
        select: { raw: true, outgoing: true },
      });
      // One we sent has no payload of Meta's: what it sent says the same.
      const stored = row?.raw ?? row?.outgoing;
      return stored ? parseJson(stored) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  /** By Meta's id. A status can come before we saved that id, and then only our
   *  reference, which Meta returns, finds the message. */
  private async findSent(
    tx: Prisma.TransactionClient,
    deviceId: string,
    { waMessageId, reference }: StatusUpdate,
  ): Promise<{ id: string } | null> {
    const ours = {
      device_id: deviceId,
      type: "OUTBOUND",
      chat: { type: "WHATSAPP_OFFICIAL" },
    } as const;
    const select = { id: true };
    return (
      (await tx.message.findFirst({
        where: { ...ours, wa_message_id: waMessageId },
        select,
      })) ??
      (reference === null
        ? null
        : await tx.message.findFirst({
            where: { ...ours, id: reference, wa_message_id: null },
            select,
          }))
    );
  }

  private async linkRecipient(
    tx: Prisma.TransactionClient,
    deviceId: string,
    messageId: string,
    { to }: StatusUpdate,
  ): Promise<string | null> {
    const message = await tx.message.findUnique({
      where: { id: messageId },
      select: {
        account_id: true,
        chat_id: true,
        chat: { select: { deleted_at: true } },
      },
    });
    if (!message || !to) return null;
    const person = await findChatPerson(tx, message.chat_id);
    const isLinked =
      (to.bsuid === null || person?.bsuid === to.bsuid) &&
      (to.phone === null || person?.phone === to.phone);
    // With another BSUID, or with nothing but a phone to compare, this is not
    // enough to change who the chat belongs to.
    const canLink = !person?.bsuid || person.bsuid === to.bsuid;
    // A send queued before its chat was deleted: the chat stays as it is.
    if (!isLinked && canLink && message.chat.deleted_at === null) {
      await resolveChat(tx, { accountId: message.account_id, deviceId }, to, {
        knownChatId: message.chat_id,
      });
    }
    return lockChatOf(tx, deviceId, messageId);
  }
}

/** The chat of the device whose contact has this BSUID (the live one first). */
async function chatOfBsuid(
  tx: Prisma.TransactionClient,
  deviceId: string,
  bsuid: string,
): Promise<{ id: string; account_id: string; deleted: boolean } | null> {
  const [row] = await tx.$queryRaw<
    { id: string; account_id: string; deleted: boolean }[]
  >`
    SELECT c.id, c.account_id, c.deleted_at IS NOT NULL AS deleted
    FROM chat c
    JOIN device_whatsapp_official o ON o.device_id = c.device_id
    JOIN messaging_identity i ON i.contact_id = c.contact_id
      AND i.channel = 'WHATSAPP_CLOUD' AND i.identifier_type = 'BSUID'
      AND i.scope = o.official_account_id AND i.external_id = ${bsuid}
    WHERE c.device_id = ${deviceId}
    ORDER BY c.deleted_at IS NULL DESC, c.id
    LIMIT 1`;
  return row ?? null;
}
