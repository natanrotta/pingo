import {
  ScheduledMessage,
  type ScheduledMessageProps,
} from "@modules/conversations/domain/entity/scheduled-message.entity";
import type {
  CreateScheduledMessageData,
  IScheduledMessagesRepository,
  ScheduledMessageClaim,
  ScheduledMessageOutcome,
  UpdateScheduledMessageData,
  UpdateScheduledMessageResult,
} from "@modules/conversations/domain/repository/scheduled-messages-repository.interface";
import { makeScheduledMessageProps } from "./scheduled-message.factory";

/** In-memory scheduled messages for specs, with the rules of the real one:
 *  the cap, the lease of a send, and what may still change. */
export class InMemoryScheduledMessagesRepository implements IScheduledMessagesRepository {
  private readonly rows: ScheduledMessageProps[] = [];

  /** A row as it is, whatever its state. */
  add(overrides: Partial<ScheduledMessageProps> = {}): ScheduledMessage {
    const row = makeScheduledMessageProps(overrides);
    this.rows.push(row);
    return new ScheduledMessage({ ...row });
  }

  /** The row now, for a spec to look at. */
  read(id: string): ScheduledMessageProps | undefined {
    const row = this.rows.find((candidate) => candidate.id === id);
    return row && { ...row };
  }

  private waiting(accountId: string, chatId: string, exceptId?: string) {
    return this.rows.filter(
      (row) =>
        row.accountId === accountId &&
        row.chatId === chatId &&
        row.status === "SCHEDULED" &&
        row.id !== exceptId,
    ).length;
  }

  private isBeingSent(row: ScheduledMessageProps, now: Date): boolean {
    return new ScheduledMessage(row).busyUntil(now) !== null;
  }

  async create(
    data: CreateScheduledMessageData,
    maxPerChat: number,
  ): Promise<ScheduledMessage | null> {
    if (this.waiting(data.accountId, data.chatId) >= maxPerChat) return null;
    return this.add({ ...data });
  }

  async findById(
    accountId: string,
    id: string,
  ): Promise<ScheduledMessage | null> {
    const row = this.rows.find(
      (candidate) => candidate.id === id && candidate.accountId === accountId,
    );
    return row ? new ScheduledMessage({ ...row }) : null;
  }

  async listOpenByChat(
    accountId: string,
    chatId: string,
  ): Promise<ScheduledMessage[]> {
    return this.rows
      .filter(
        (row) =>
          row.accountId === accountId &&
          row.chatId === chatId &&
          (row.status === "SCHEDULED" || row.status === "FAILED"),
      )
      .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime())
      .map((row) => new ScheduledMessage({ ...row }));
  }

  async update(
    accountId: string,
    id: string,
    data: UpdateScheduledMessageData,
    maxPerChat: number,
    now: Date,
  ): Promise<UpdateScheduledMessageResult> {
    const row = this.rows.find(
      (candidate) => candidate.id === id && candidate.accountId === accountId,
    );
    if (!row) return "not_found";
    if (this.waiting(accountId, row.chatId, id) >= maxPerChat) {
      return "limit_reached";
    }
    const isOpen = row.status === "SCHEDULED" || row.status === "FAILED";
    if (!isOpen || this.isBeingSent(row, now)) return "not_editable";
    Object.assign(row, {
      ...(data.body !== undefined && { body: data.body }),
      ...(data.scheduledAt !== undefined && { scheduledAt: data.scheduledAt }),
      status: "SCHEDULED",
      error: null,
      claimedAt: null,
      updatedAt: now,
    });
    return new ScheduledMessage({ ...row });
  }

  async cancel(accountId: string, id: string, now: Date): Promise<boolean> {
    const row = this.rows.find(
      (candidate) => candidate.id === id && candidate.accountId === accountId,
    );
    if (!row) return false;
    const isOpen = row.status === "SCHEDULED" || row.status === "FAILED";
    if (!isOpen || this.isBeingSent(row, now)) return false;
    Object.assign(row, { status: "CANCELED", error: null, claimedAt: null });
    return true;
  }

  async claimDueInternal(
    id: string,
    scheduledAt: Date,
    now: Date,
  ): Promise<ScheduledMessageClaim> {
    const row = this.rows.find(
      (candidate) =>
        candidate.id === id &&
        candidate.status === "SCHEDULED" &&
        candidate.scheduledAt.getTime() === scheduledAt.getTime(),
    );
    if (!row) return null;
    const busyUntil = new ScheduledMessage(row).busyUntil(now);
    if (busyUntil) return { busyUntil };
    row.claimedAt = now;
    return { message: new ScheduledMessage({ ...row }) };
  }

  async settleInternal(
    id: string,
    outcome: ScheduledMessageOutcome,
  ): Promise<void> {
    const row = this.rows.find(
      (candidate) =>
        candidate.id === id &&
        candidate.status === "SCHEDULED" &&
        candidate.claimedAt !== null,
    );
    if (!row) return;
    Object.assign(row, {
      status: outcome.status,
      messageId: outcome.status === "SENT" ? outcome.messageId : null,
      error: outcome.status === "FAILED" ? outcome.error : null,
      claimedAt: null,
    });
  }

  async pendingInternal(
    limit: number,
    after?: { id: string; scheduledAt: Date },
  ): Promise<{ accountId: string; id: string; scheduledAt: Date }[]> {
    return this.rows
      .filter((row) => row.status === "SCHEDULED")
      .filter(
        (row) =>
          !after ||
          row.scheduledAt > after.scheduledAt ||
          (+row.scheduledAt === +after.scheduledAt && row.id > after.id),
      )
      .sort(
        (a, b) => +a.scheduledAt - +b.scheduledAt || a.id.localeCompare(b.id),
      )
      .slice(0, limit)
      .map(({ accountId, id, scheduledAt }) => ({
        accountId,
        id,
        scheduledAt,
      }));
  }
}
