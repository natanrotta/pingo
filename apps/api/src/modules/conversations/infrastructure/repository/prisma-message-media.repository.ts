import { injectable } from "tsyringe";
import type { DeviceType, MediaStatus } from "@pingo/shared-types";
import { CHAT_PERSON, personOf } from "@core/database/chat-person";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type { Prisma } from "@generated/prisma/client";
import type { AvatarTarget } from "@modules/conversations/domain/provider/channel.interface";
import type {
  ClaimedMedia,
  IMessageMediaRepository,
  MessageMedia,
  StoredAvatar,
} from "@modules/conversations/domain/repository/message-media-repository.interface";

const MEDIA = {
  id: true,
  account_id: true,
  device_id: true,
  media_status: true,
  media_key: true,
  media_mime_type: true,
  deleted_at: true,
  chat: { select: { type: true } },
} as const satisfies Prisma.messageSelect;

type MediaRow = Prisma.messageGetPayload<{ select: typeof MEDIA }>;

/** A message without media has none. One that was deleted lost its file, even
 *  before the daily task cleared the row. */
const toMedia = (row: MediaRow): MessageMedia | null =>
  row.media_status === null
    ? null
    : {
        id: row.id,
        accountId: row.account_id,
        deviceId: row.device_id,
        messageId: row.id,
        deviceType: row.chat.type,
        status: (row.deleted_at === null
          ? row.media_status.toLowerCase()
          : "unavailable") as MediaStatus,
        storageKey: row.deleted_at === null ? row.media_key : null,
        mimeType: row.media_mime_type,
      };

const run = async <T>(work: () => Promise<T>): Promise<T> => {
  try {
    return await work();
  } catch (error) {
    throw mapPrismaError(error);
  }
};

@injectable()
export class PrismaMessageMediaRepository implements IMessageMediaRepository {
  find(accountId: string, messageId: string): Promise<MessageMedia | null> {
    return run(async () => {
      const row = await prisma.message.findFirst({
        select: MEDIA,
        where: { id: messageId, account_id: accountId },
      });
      return row ? toMedia(row) : null;
    });
  }

  findByMessage(
    accountId: string,
    deviceId: string,
    messageId: string,
  ): Promise<MessageMedia | null> {
    return run(async () => {
      const row = await prisma.message.findFirst({
        select: MEDIA,
        where: { id: messageId, device_id: deviceId, account_id: accountId },
      });
      return row ? toMedia(row) : null;
    });
  }

  findAvatar(accountId: string, chatId: string): Promise<StoredAvatar | null> {
    return run(async () => {
      // Nothing of a deleted chat, or of a deleted contact, is shown again.
      const chat = await prisma.chat.findFirst({
        where: {
          id: chatId,
          account_id: accountId,
          deleted_at: null,
          OR: [{ contact_id: null }, { contact: { deleted_at: null } }],
        },
        select: CHAT_PERSON,
      });
      const person = chat && personOf(chat);
      return person?.avatarKey && person.avatarCheckedAt
        ? { storageKey: person.avatarKey, checkedAt: person.avatarCheckedAt }
        : null;
    });
  }

  isKeyUsed(accountId: string, storageKey: string): Promise<boolean> {
    return run(
      async () =>
        (await prisma.message.count({
          where: { account_id: accountId, media_key: storageKey },
          take: 1,
        })) > 0,
    );
  }

  claimPendingInternal(
    deviceId: string,
    now: Date,
    limit: number,
    leaseUntil: Date,
  ): Promise<ClaimedMedia[]> {
    return run(() =>
      prisma.$transaction(async (tx) => {
        // Never waits for a row in use: whoever holds it is storing it, or
        // another process took it in this same round.
        const due = await tx.$queryRaw<
          { id: string; media_attempts: number }[]
        >`
          SELECT id, media_attempts FROM message
          WHERE media_status = 'PENDING' AND device_id = ${deviceId}
            AND (media_next_at IS NULL OR media_next_at <= ${now})
          ORDER BY media_next_at NULLS FIRST
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED`;
        const claimed: ClaimedMedia[] = [];
        for (const row of due) {
          const attempts = row.media_attempts + 1;
          // `updated_at` stays: it can be the time of a receipt.
          await tx.$executeRaw`
            UPDATE message
            SET media_attempts = ${attempts}, media_next_at = ${leaseUntil}
            WHERE id = ${row.id}`;
          claimed.push({ messageId: row.id, attempts });
        }
        return claimed;
      }),
    );
  }

  pendingDevicesInternal(
    limit: number,
  ): Promise<{ deviceId: string; dueAt: Date }[]> {
    return run(async () => {
      const rows = await prisma.$queryRaw<
        { device_id: string; due_at: Date | null }[]
      >`
        SELECT device_id, min(media_next_at) AS due_at FROM message
        WHERE media_status = 'PENDING'
        GROUP BY device_id
        LIMIT ${limit}`;
      return rows.map((row) => ({
        deviceId: row.device_id,
        dueAt: row.due_at ?? new Date(0),
      }));
    });
  }

  findInternal(messageId: string): Promise<MessageMedia | null> {
    return run(async () => {
      const row = await prisma.message.findUnique({
        select: MEDIA,
        where: { id: messageId },
      });
      return row ? toMedia(row) : null;
    });
  }

  markStoredInternal(
    messageId: string,
    stored: { storageKey: string; sizeBytes: number; mimeType: string },
  ): Promise<boolean> {
    return run(async () => {
      const count = await prisma.$executeRaw`
        UPDATE message SET
          media_status = 'STORED', media_key = ${stored.storageKey},
          media_size = ${stored.sizeBytes}, media_mime_type = ${stored.mimeType},
          media_next_at = NULL
        WHERE id = ${messageId} AND media_status = 'PENDING'
          AND deleted_at IS NULL`;
      return count > 0;
    });
  }

  async settleInternal(
    messageId: string,
    status: "UNAVAILABLE" | "NOT_STORED" | "FAILED",
  ): Promise<void> {
    await run(
      () => prisma.$executeRaw`
        UPDATE message
        SET media_status = ${status}::media_status, media_next_at = NULL
        WHERE id = ${messageId} AND media_status = 'PENDING'`,
    );
  }

  releaseDeletedInternal(limit: number): Promise<string[]> {
    return run(async () => {
      if (limit <= 0) return [];
      // Drain references independently of the number of distinct orphaned files.
      for (;;) {
        const processed = await prisma.$transaction(async (tx) => {
          const freed = await tx.$queryRaw<{ media_key: string | null }[]>`
 WITH gone AS (
 SELECT id, media_key FROM message
 WHERE deleted_at IS NOT NULL AND (media_key IS NOT NULL OR media_status='PENDING')
 ORDER BY id LIMIT ${limit} FOR UPDATE SKIP LOCKED)
 UPDATE message m SET media_key=NULL,media_status='UNAVAILABLE',media_next_at=NULL
 FROM gone WHERE m.id=gone.id RETURNING gone.media_key`;
          const keys = [
            ...new Set(
              freed.flatMap((row) => (row.media_key ? [row.media_key] : [])),
            ),
          ].sort();
          if (keys.length)
            await tx.media_deletion.createMany({
              data: keys.map((key) => ({ key, next_at: new Date(0) })),
              skipDuplicates: true,
            });
          return freed.length;
        });
        if (processed < limit) break;
      }
      // A crash or a failed delete leaves a timed lease for the next sweep.
      return prisma.$transaction(async (tx) => {
        await tx.$executeRaw`DELETE FROM media_deletion d WHERE next_at<=now()
 AND EXISTS (SELECT 1 FROM message m WHERE m.media_key=d.key)`;
        const leased = await tx.$queryRaw<{ key: string }[]>`
 WITH due AS (
 SELECT key FROM media_deletion d WHERE next_at<=now()
 AND NOT EXISTS (SELECT 1 FROM message m WHERE m.media_key=d.key)
 ORDER BY next_at,key LIMIT ${limit} FOR UPDATE SKIP LOCKED)
 UPDATE media_deletion d SET attempts=attempts+1,next_at=now()+interval '30 minutes'
 FROM due WHERE due.key=d.key RETURNING d.key`;
        return leased.map((r) => r.key);
      });
    });
  }
  async completeDeletionInternal(key: string): Promise<void> {
    await prisma.media_deletion.deleteMany({ where: { key } });
  }

  claimAvatarChecksInternal(
    deviceId: string,
    types: DeviceType[],
    before: Date,
    now: Date,
    limit: number,
  ): Promise<string[]> {
    if (types.length === 0) return Promise.resolve([]);
    return run(async () => {
      // Never waits for a row in use: the connector locks a chat to save a
      // message, and a link locks the contacts. A group's photo is the
      // chat's.
      const groups = await prisma.$queryRaw<{ id: string }[]>`
        UPDATE chat SET avatar_checked_at = ${now}
        WHERE id IN (
          SELECT id FROM chat
          WHERE is_group AND device_id = ${deviceId}
            AND type::text = ANY(${types}::text[])
            AND deleted_at IS NULL
            AND (avatar_checked_at IS NULL OR avatar_checked_at < ${before})
          ORDER BY avatar_checked_at NULLS FIRST
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED)
        RETURNING id`;
      const left = limit - groups.length;
      if (left <= 0) return groups.map((row) => row.id);
      // A person's is the contact's, asked through its newest live chat of
      // these channels: one photo per person, whatever chats it has. The
      // contacts due come first, from their index (`contact_avatar_due_idx`),
      // and only then their chat. One with no such chat is marked too, and
      // asked again in a week, or as soon as a chat is linked to it
      // (`resolve_chat_contact` clears its check).
      const people = await prisma.$queryRaw<{ chat_id: string }[]>`
        WITH picked AS (
          SELECT ct.id FROM contact ct
          WHERE ct.deleted_at IS NULL
            AND (ct.avatar_checked_at IS NULL OR ct.avatar_checked_at < ${before})
            AND EXISTS (
              SELECT 1 FROM chat c
              WHERE c.contact_id = ct.id AND c.device_id = ${deviceId}
                AND c.deleted_at IS NULL)
          ORDER BY ct.avatar_checked_at ASC NULLS FIRST, ct.id
          LIMIT ${left}
          FOR UPDATE SKIP LOCKED
        ), marked AS (
          UPDATE contact SET avatar_checked_at = ${now}
          FROM picked WHERE contact.id = picked.id
          RETURNING contact.id
        )
        SELECT newest.id AS chat_id FROM marked
        CROSS JOIN LATERAL (
          SELECT c.id FROM chat c
          WHERE c.contact_id = marked.id AND c.deleted_at IS NULL
            AND c.device_id = ${deviceId}
            AND c.type::text = ANY(${types}::text[])
          ORDER BY c.last_message_at DESC NULLS LAST, c.id
          LIMIT 1) AS newest`;
      return [
        ...groups.map((row) => row.id),
        ...people.map((row) => row.chat_id),
      ];
    });
  }

  avatarTargetInternal(
    chatId: string,
  ): Promise<(AvatarTarget & { deviceType: DeviceType }) | null> {
    return run(async () => {
      const chat = await prisma.chat.findUnique({
        where: { id: chatId },
        select: { account_id: true, jid: true, ...CHAT_PERSON },
      });
      if (!chat) return null;
      const person = personOf(chat);
      return {
        accountId: chat.account_id,
        deviceId: chat.device_id,
        deviceType: chat.type,
        chatId,
        isGroup: chat.is_group,
        jid: chat.jid,
        phone: person.phone,
        igsid: person.igsid,
        username: person.username,
      };
    });
  }

  setAvatarInternal(
    chatId: string,
    storageKey: string | null,
    now: Date,
  ): Promise<{ saved: boolean; replaced: string | null }> {
    return run(async () => {
      // On the group's chat, or on the person's contact: one owner per key.
      const [row] = await prisma.$queryRaw<{ replaced: string | null }[]>`
        WITH target AS (
          -- Held, so its contact cannot change meanwhile (a merge).
          SELECT id, is_group, contact_id FROM chat WHERE id = ${chatId}
          FOR SHARE
        ), old_group AS (
          SELECT c.id, c.avatar_key FROM chat c JOIN target t ON t.id = c.id
          WHERE t.is_group
          FOR UPDATE OF c
        ), old_person AS (
          SELECT ct.id, ct.avatar_key FROM contact ct
          JOIN target t ON t.contact_id = ct.id
          WHERE NOT t.is_group
          FOR UPDATE OF ct
        ), saved_group AS (
          UPDATE chat c SET avatar_key = ${storageKey}, avatar_checked_at = ${now}
          FROM old_group old WHERE c.id = old.id
          RETURNING old.avatar_key AS replaced
        ), saved_person AS (
          UPDATE contact ct SET avatar_key = ${storageKey}, avatar_checked_at = ${now}
          FROM old_person old WHERE ct.id = old.id
          RETURNING old.avatar_key AS replaced
        )
        SELECT replaced FROM saved_group
        UNION ALL
        SELECT replaced FROM saved_person`;
      if (!row) return { saved: false, replaced: null };
      return {
        saved: true,
        replaced: row.replaced === storageKey ? null : row.replaced,
      };
    });
  }
}
