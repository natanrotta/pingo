import type { DeviceType, MediaStatus } from "@pingo/shared-types";
import type { AvatarTarget } from "@modules/conversations/domain/provider/channel.interface";

/** The file of a message: columns of the message itself, so its id is the
 *  message's. */
export interface MessageMedia {
  /** The message. */
  id: string;
  accountId: string;
  deviceId: string;
  messageId: string;
  /** Of the message's chat. */
  deviceType: DeviceType;
  status: MediaStatus;
  /** Set while the file is in the storage. */
  storageKey: string | null;
  mimeType: string | null;
}

export interface StoredAvatar {
  storageKey: string;
  checkedAt: Date;
}

/** A file the media job took: `attempts` counts this one. */
export interface ClaimedMedia {
  messageId: string;
  attempts: number;
}

/**
 * The files of the messages and the photos of the chats, kept in the storage.
 * Whoever inserts a message with media says that its file is pending
 * (`message.media_status`); the media job of its device copies it as soon as
 * the message's event is told, and the daily task deletes the file of a
 * message that was deleted.
 */
export interface IMessageMediaRepository {
  // ── Tenant-scoped (request-driven, R1) ──────────────────────────────────
  /** By the id of its message. Null for a message without media. */
  find(accountId: string, messageId: string): Promise<MessageMedia | null>;
  findByMessage(
    accountId: string,
    deviceId: string,
    messageId: string,
  ): Promise<MessageMedia | null>;
  /** Of the person of a private chat, or of the group; none for a deleted
   *  chat or contact. */
  findAvatar(accountId: string, chatId: string): Promise<StoredAvatar | null>;
  /** Whether a message of the account has this file. */
  isKeyUsed(accountId: string, storageKey: string): Promise<boolean>;

  // ── System-triggered (no tenant scope; never reachable from a request) ───
  /**
   * The device's pending files that are due, each locked while it is taken
   * (`FOR UPDATE SKIP LOCKED`), so two processes never get the same. Taking
   * one counts an attempt and hides it until `leaseUntil`: a process that
   * dies leaves it to the device's next job after that.
   */
  claimPendingInternal(
    deviceId: string,
    now: Date,
    limit: number,
    leaseUntil: Date,
  ): Promise<ClaimedMedia[]>;
  /** The devices with pending files, with when the first is due: what the
   *  jobs must cover after a time nobody listened. */
  pendingDevicesInternal(
    limit: number,
  ): Promise<{ deviceId: string; dueAt: Date }[]>;
  findInternal(messageId: string): Promise<MessageMedia | null>;
  /** Only a pending one of a message that was not deleted changes. False when
   *  none did: the file is nobody's. */
  markStoredInternal(
    messageId: string,
    stored: { storageKey: string; sizeBytes: number; mimeType: string },
  ): Promise<boolean>;
  /** Only a pending one changes. FAILED: it was tried enough. */
  settleInternal(
    messageId: string,
    status: "UNAVAILABLE" | "NOT_STORED" | "FAILED",
  ): Promise<void>;
  /**
   * The messages that were deleted (for everybody, or only in Pingo) lose
   * their files: the rows are cleared, and the keys that no other message has
   * are returned, for the caller to delete from the storage. A deleted one
   * whose file was still pending is settled too.
   */
  releaseDeletedInternal(limit: number): Promise<string[]>;
  completeDeletionInternal(key: string): Promise<void>;

  /** The device's chats of these types whose photo was not asked for since `before`:
   *  a group's, on its chat, and a person's, on its contact, asked through its
   *  newest live chat (one per contact). They then count as asked; a contact
   *  without such a chat too (it is asked again once a chat is linked). At
   *  most `limit` are taken, so fewer chats may come back. */
  claimAvatarChecksInternal(
    deviceId: string,
    types: DeviceType[],
    before: Date,
    now: Date,
    limit: number,
  ): Promise<string[]>;
  avatarTargetInternal(
    chatId: string,
  ): Promise<(AvatarTarget & { deviceType: DeviceType }) | null>;
  /** On the group's chat, or on the contact of a person's. Null: it has none.
   *  `saved` is false when there is nowhere to keep it (the chat is gone, or
   *  not linked to a contact yet); `replaced` is the key it had before, whose
   *  file is the caller's to delete. */
  setAvatarInternal(
    chatId: string,
    storageKey: string | null,
    now: Date,
  ): Promise<{ saved: boolean; replaced: string | null }>;
}
