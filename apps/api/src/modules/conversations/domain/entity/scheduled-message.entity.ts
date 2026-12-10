import type { ScheduledMessageDTO } from "@pingo/shared-types";
import {
  SCHEDULED_MESSAGE_LEASE_MS,
  type ScheduledMessageStatus,
} from "@modules/conversations/domain/value-object/scheduled-message-status";

export interface ScheduledMessageProps {
  id: string;
  accountId: string;
  chatId: string;
  deviceId: string;
  createdByUserId: string;
  body: string;
  scheduledAt: Date;
  status: ScheduledMessageStatus;
  /** The message it became, once SENT. */
  messageId: string | null;
  /** The `ErrorCode` of what refused it, when FAILED. */
  error: string | null;
  /** When the job that is sending it took it. */
  claimedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** A text held for a chat until its time. */
export class ScheduledMessage {
  constructor(private readonly props: ScheduledMessageProps) {}

  get id(): string {
    return this.props.id;
  }

  get accountId(): string {
    return this.props.accountId;
  }

  get chatId(): string {
    return this.props.chatId;
  }

  get deviceId(): string {
    return this.props.deviceId;
  }

  get createdByUserId(): string {
    return this.props.createdByUserId;
  }

  get body(): string {
    return this.props.body;
  }

  get scheduledAt(): Date {
    return this.props.scheduledAt;
  }

  get status(): ScheduledMessageStatus {
    return this.props.status;
  }

  get messageId(): string | null {
    return this.props.messageId;
  }

  get error(): string | null {
    return this.props.error;
  }

  get claimedAt(): Date | null {
    return this.props.claimedAt;
  }

  /** Still listed above the composer: it waits, or it failed. */
  get isOpen(): boolean {
    return this.status === "SCHEDULED" || this.status === "FAILED";
  }

  /** Until when its send keeps it; `null` when nobody is sending it. */
  busyUntil(now: Date): Date | null {
    if (this.status !== "SCHEDULED" || !this.claimedAt) return null;
    const until = this.claimedAt.getTime() + SCHEDULED_MESSAGE_LEASE_MS;
    return until > now.getTime() ? new Date(until) : null;
  }

  /** `errorText` words the code of a failure for who reads it. */
  toJSON(errorText: (code: string) => string): ScheduledMessageDTO {
    const { error } = this.props;
    return {
      id: this.id,
      chatId: this.chatId,
      deviceId: this.deviceId,
      body: this.body,
      scheduledAt: this.scheduledAt.toISOString(),
      status: this.status,
      messageId: this.messageId,
      error: error === null ? null : { code: error, message: errorText(error) },
      createdAt: this.props.createdAt.toISOString(),
    };
  }
}
