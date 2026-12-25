import { randomUUID } from "node:crypto";
import type {
  ContactEmailDTO,
  EmailRecipientEventDTO,
  EmailRecipientEventType,
  EmailCampaignPauseReason,
  EmailCampaignStatus,
  EmailRecipientStatus,
} from "@pingo/shared-types";
import { EMAIL_RECIPIENT_EVENT_TYPES } from "@pingo/shared-types";
import { emptyCampaignTally } from "@modules/email-marketing/domain/value-object/email-campaign-metrics";
import {
  EmailCampaign,
  emptyCampaignCounts,
  type EmailCampaignCopy,
} from "@modules/email-marketing/domain/entity/email-campaign.entity";
import { EmailRecipient } from "@modules/email-marketing/domain/entity/email-recipient.entity";
import type {
  CreateEmailCampaignData,
  EmailCampaignChanges,
  EmailCampaignTransition,
  IEmailCampaignsRepository,
  RecipientData,
  RecipientPageQuery,
} from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import type {
  IEmailSendsRepository,
  SendCandidate,
  SendSettlement,
  SendingCampaign,
  PendingSends,
  UnsubscribeTarget,
} from "@modules/email-marketing/domain/repository/email-sends-repository.interface";
import type { ConnectionRow } from "./in-memory-email-connections.repository";
import type { TemplateLookup } from "./in-memory-email-templates.repository";

export interface CampaignRow {
  id: string;
  accountId: string;
  name: string;
  templateId: string;
  copy: EmailCampaignCopy | null;
  status: EmailCampaignStatus;
  pausedReason: EmailCampaignPauseReason | null;
  scheduledAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface RecipientRow {
  id: string;
  accountId: string;
  campaignId: string;
  contactId: string;
  email: string;
  status: EmailRecipientStatus;
  error: string | null;
  attempts: number;
  providerEmailId: string | null;
  sentAt: Date | null;
  deliveredAt: Date | null;
  openedAt: Date | null;
  clickedAt: Date | null;
  unsubscribedAt: Date | null;
  /** When it last changed (the database's `updated_at`). */
  updatedAt: Date;
}

const LEFT: EmailRecipientStatus[] = ["QUEUED", "SENDING"];
const OPEN: EmailCampaignStatus[] = ["DRAFT", "SCHEDULED", "SENDING", "PAUSED"];

/**
 * Campaigns, recipients and the send job's claims in memory, with the
 * database's rules: one contact per campaign, the account's lock. Recipient ids grow in order, so a page is stable.
 */
export class InMemoryEmailCampaignsRepository
  implements IEmailCampaignsRepository, IEmailSendsRepository
{
  readonly campaigns = new Map<string, CampaignRow>();
  readonly recipients = new Map<string, RecipientRow>();
  /** The accounts whose lease is taken. */
  readonly locks = new Set<string>();
  /** The live contacts' names, by id: what a recipients search matches. */
  readonly contactNames = new Map<string, string>();
  private sequence = 0;
  private clock = Date.parse("2026-01-01T12:00:00Z");

  constructor(
    private readonly templates?: TemplateLookup,
    private readonly connections?: { rows: Map<string, ConnectionRow> },
  ) {}

  private tick(): Date {
    this.clock += 1000;
    return new Date(this.clock);
  }

  private nextRecipientId(): string {
    this.sequence += 1;
    return `r-${String(this.sequence).padStart(6, "0")}`;
  }

  private toEntity(row: CampaignRow): EmailCampaign {
    const counts = emptyCampaignCounts();
    const tally = emptyCampaignTally();
    for (const recipient of this.recipients.values()) {
      if (recipient.campaignId !== row.id) continue;
      counts[recipient.status] += 1;
      counts.total += 1;
      if (recipient.sentAt) tally.sent += 1;
      if (recipient.deliveredAt) tally.delivered += 1;
      if (recipient.openedAt) tally.opened += 1;
      if (recipient.clickedAt) tally.clicked += 1;
      if (recipient.unsubscribedAt) tally.unsubscribed += 1;
      if (!tally.lastActivityAt || recipient.updatedAt > tally.lastActivityAt) {
        tally.lastActivityAt = recipient.updatedAt;
      }
    }
    const template = this.templates?.findAnyInternal(row.templateId);
    return new EmailCampaign({
      ...row,
      templateName: template?.name ?? "Template",
      templateDeleted: template?.deleted ?? false,
      counts,
      tally,
    });
  }

  private of(accountId: string, id: string): CampaignRow | null {
    const row = this.campaigns.get(id);
    return row && row.accountId === accountId ? row : null;
  }

  /** Replaces the campaign's recipients with `recipients`. */
  private place(row: CampaignRow, recipients: RecipientData[]): void {
    for (const [id, recipient] of this.recipients) {
      if (recipient.campaignId === row.id) this.recipients.delete(id);
    }
    for (const recipient of recipients) {
      const id = this.nextRecipientId();
      this.recipients.set(id, {
        id,
        accountId: row.accountId,
        campaignId: row.id,
        contactId: recipient.contactId,
        email: recipient.email,
        status: "QUEUED",
        error: null,
        attempts: 0,
        providerEmailId: null,
        sentAt: null,
        deliveredAt: null,
        openedAt: null,
        clickedAt: null,
        unsubscribedAt: null,
        updatedAt: new Date(),
      });
    }
  }

  async list(
    accountId: string,
    filter: { status?: EmailCampaignStatus },
    limit: number,
  ): Promise<EmailCampaign[]> {
    return [...this.campaigns.values()]
      .filter(
        (row) =>
          row.accountId === accountId &&
          (!filter.status || row.status === filter.status),
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map((row) => this.toEntity(row));
  }

  async listStartedBetween(
    accountId: string,
    { from, to }: { from: Date; to: Date },
    limit: number,
  ): Promise<EmailCampaign[]> {
    return [...this.campaigns.values()]
      .flatMap((row) =>
        row.accountId === accountId &&
        row.startedAt &&
        row.startedAt >= from &&
        row.startedAt < to
          ? [{ row, startedAt: row.startedAt }]
          : [],
      )
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
      .slice(0, limit)
      .map(({ row }) => this.toEntity(row));
  }

  async findById(accountId: string, id: string): Promise<EmailCampaign | null> {
    const row = this.of(accountId, id);
    return row ? this.toEntity(row) : null;
  }

  async create(
    accountId: string,
    data: CreateEmailCampaignData,
  ): Promise<EmailCampaign> {
    const now = this.tick();
    const row: CampaignRow = {
      id: randomUUID(),
      accountId,
      name: data.name,
      templateId: data.templateId,
      copy: data.copy,
      status: data.status,
      pausedReason: null,
      scheduledAt: data.scheduledAt,
      startedAt: data.startedAt,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.place(row, data.recipients);
    this.campaigns.set(row.id, row);
    return this.toEntity(row);
  }

  async update(
    accountId: string,
    id: string,
    statuses: EmailCampaignStatus[],
    changes: EmailCampaignChanges,
  ): Promise<EmailCampaign | null> {
    const row = this.of(accountId, id);
    if (!row || !statuses.includes(row.status)) return null;
    if (changes.recipients) this.place(row, changes.recipients);
    if (changes.name !== undefined) row.name = changes.name;
    if (changes.templateId !== undefined) row.templateId = changes.templateId;
    if (changes.copy !== undefined) row.copy = changes.copy;
    row.updatedAt = this.tick();
    return this.toEntity(row);
  }

  async transition(
    accountId: string,
    id: string,
    t: EmailCampaignTransition,
  ): Promise<boolean> {
    const row = this.of(accountId, id);
    if (!row || !t.from.includes(row.status)) return false;
    row.status = t.to;
    if (t.copy !== undefined) row.copy = t.copy;
    if (t.scheduledAt !== undefined) row.scheduledAt = t.scheduledAt;
    if (t.startedAt !== undefined) row.startedAt = t.startedAt;
    if (t.completedAt !== undefined) row.completedAt = t.completedAt;
    if (t.pausedReason !== undefined) row.pausedReason = t.pausedReason;
    row.updatedAt = this.tick();
    return true;
  }

  async listRecipients(
    accountId: string,
    campaignId: string,
    query: RecipientPageQuery,
  ): Promise<{ recipients: EmailRecipient[]; next: string | null }> {
    const rows = [...this.recipients.values()]
      .filter(
        (r) =>
          r.accountId === accountId &&
          r.campaignId === campaignId &&
          (!query.status || r.status === query.status) &&
          (!query.event || this.eventOf(r, query.event) !== null) &&
          (!query.search || this.matches(r, query.search)) &&
          (!query.after || r.id > query.after),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    const page = rows.slice(0, query.limit);
    return {
      recipients: page.map(
        (r) =>
          new EmailRecipient({
            ...r,
            event: query.event ? this.eventOf(r, query.event) : null,
          }),
      ),
      next: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  /** One of each kind: how many times is the database's. */
  private eventOf(
    row: RecipientRow,
    type: EmailRecipientEventType,
  ): EmailRecipientEventDTO | null {
    const at = {
      SENT: row.sentAt,
      DELIVERED: row.deliveredAt,
      OPENED: row.openedAt,
      CLICKED: row.clickedAt,
      BOUNCED: row.status === "BOUNCED" ? row.updatedAt : null,
      COMPLAINED: row.status === "COMPLAINED" ? row.updatedAt : null,
      UNSUBSCRIBED: row.unsubscribedAt,
    }[type]?.toISOString();
    return at ? { type, count: 1, firstAt: at, lastAt: at } : null;
  }

  async recipientContactIds(
    accountId: string,
    campaignId: string,
  ): Promise<string[]> {
    return [...this.recipients.values()].flatMap((r) =>
      r.accountId === accountId &&
      r.campaignId === campaignId &&
      r.status === "QUEUED"
        ? [r.contactId]
        : [],
    );
  }

  async listByContact(
    accountId: string,
    contactId: string,
    limit: number,
  ): Promise<ContactEmailDTO[]> {
    return [...this.recipients.values()]
      .flatMap((row) => {
        const campaign = this.campaigns.get(row.campaignId);
        if (
          row.accountId !== accountId ||
          row.contactId !== contactId ||
          !row.sentAt ||
          !campaign
        ) {
          return [];
        }
        return [{ row, campaign, sentAt: row.sentAt }];
      })
      .sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime())
      .slice(0, limit)
      .map(({ row, campaign, sentAt }) => ({
        id: row.id,
        campaignId: row.campaignId,
        campaignName: campaign.name,
        subject: campaign.copy?.subject ?? null,
        email: row.email,
        status: row.status,
        error: row.error,
        sentAt: sentAt.toISOString(),
        events: EMAIL_RECIPIENT_EVENT_TYPES.flatMap(
          (type) => this.eventOf(row, type) ?? [],
        ),
        links: [],
      }));
  }

  private matches(recipient: RecipientRow, search: string): boolean {
    const term = search.toLowerCase();
    const name = this.contactNames.get(recipient.contactId) ?? "";
    return (
      recipient.email.toLowerCase().includes(term) ||
      name.toLowerCase().includes(term)
    );
  }

  async pauseAll(
    accountId: string,
    from: EmailCampaignStatus[],
    reason: EmailCampaignPauseReason,
  ): Promise<number> {
    let count = 0;
    for (const row of this.campaigns.values()) {
      if (row.accountId === accountId && from.includes(row.status)) {
        row.status = "PAUSED";
        row.pausedReason = reason;
        count++;
      }
    }
    return count;
  }

  async countSentSince(accountId: string, since: Date): Promise<number> {
    return [...this.recipients.values()].filter(
      (r) =>
        r.accountId === accountId &&
        ((r.sentAt !== null && r.sentAt >= since) ||
          (r.status === "SENDING" && r.updatedAt >= since)),
    ).length;
  }

  async cancel(
    accountId: string,
    id: string,
    from: EmailCampaignStatus[],
  ): Promise<boolean> {
    const row = this.of(accountId, id);
    if (!row || !from.includes(row.status)) return false;
    row.status = "CANCELED";
    row.scheduledAt = null;
    row.updatedAt = this.tick();
    for (const r of this.recipients.values()) {
      if (r.campaignId !== id || !LEFT.includes(r.status)) continue;
      r.status = "SKIPPED";
      r.error = "canceled";
      r.updatedAt = new Date();
    }
    return true;
  }

  async countOpen(accountId: string): Promise<number> {
    return [...this.campaigns.values()].filter(
      (row) => row.accountId === accountId && OPEN.includes(row.status),
    ).length;
  }

  // ── IEmailSendsRepository ─────────────────────────────────────────────

  async startDueInternal(
    campaignId: string,
    now: Date,
  ): Promise<string | null> {
    const row = this.campaigns.get(campaignId);
    if (
      !row ||
      row.status !== "SCHEDULED" ||
      row.scheduledAt === null ||
      row.scheduledAt > now
    ) {
      return null;
    }
    row.status = "SENDING";
    row.startedAt = now;
    return row.accountId;
  }

  async pausedUntilInternal(
    accountId: string,
    now: Date,
  ): Promise<Date | null> {
    const c = this.connections?.rows.get(accountId);
    const until = [c?.quotaResetsAt, c?.sendRetryAt]
      .filter((at): at is Date => at != null && at > now)
      .sort((a, b) => b.getTime() - a.getTime());
    return until[0] ?? null;
  }

  async pendingInternal(): Promise<PendingSends> {
    const rows = [...this.campaigns.values()];
    return {
      accountIds: [
        ...new Set(
          rows.filter((r) => r.status === "SENDING").map((r) => r.accountId),
        ),
      ],
      scheduled: rows
        .filter((r) => r.status === "SCHEDULED" && r.scheduledAt)
        .map((r) => ({
          campaignId: r.id,
          scheduledAt: r.scheduledAt as Date,
        })),
    };
  }

  async withAccountLeaseInternal<T>(
    accountId: string,
    _leaseMs: number,
    run: () => Promise<T>,
  ): Promise<{ acquired: true; value: T } | { acquired: false }> {
    // As in Postgres, the lease is on the connection row.
    if (this.connections && !this.connections.rows.has(accountId)) {
      return { acquired: false };
    }
    if (this.locks.has(accountId)) return { acquired: false };
    this.locks.add(accountId);
    try {
      return { acquired: true, value: await run() };
    } finally {
      this.locks.delete(accountId);
    }
  }

  private sendingOf(accountId: string): CampaignRow[] {
    return [...this.campaigns.values()]
      .filter((row) => row.accountId === accountId && row.status === "SENDING")
      .sort(
        (a, b) =>
          (a.startedAt?.getTime() ?? 0) - (b.startedAt?.getTime() ?? 0) ||
          a.id.localeCompare(b.id),
      );
  }

  async sendingCampaignsInternal(
    accountId: string,
  ): Promise<SendingCampaign[]> {
    return this.sendingOf(accountId).flatMap((row) =>
      row.copy ? [{ id: row.id, name: row.name, copy: row.copy }] : [],
    );
  }

  async countSentSinceInternal(
    accountId: string,
    since: Date,
  ): Promise<number> {
    return this.countSentSince(accountId, since);
  }

  async claimableInternal(
    accountId: string,
    limit: number,
  ): Promise<SendCandidate[]> {
    const campaigns = this.sendingOf(accountId);
    const of = (row: CampaignRow, status: EmailRecipientStatus) =>
      [...this.recipients.values()]
        .filter((r) => r.campaignId === row.id && r.status === status)
        .sort((a, b) => a.id.localeCompare(b.id));
    const stale = campaigns.flatMap((row) => of(row, "SENDING"));
    const queues = campaigns.map((row) => of(row, "QUEUED"));
    const turns: RecipientRow[] = [];
    for (let i = 0; queues.some((queue) => i < queue.length); i++) {
      for (const queue of queues) {
        const next = queue[i];
        if (next) turns.push(next);
      }
    }
    return [...stale, ...turns].slice(0, limit).map((r) => ({
      id: r.id,
      campaignId: r.campaignId,
      contactId: r.contactId,
    }));
  }

  private recipientOf(accountId: string, id: string): RecipientRow | null {
    const row = this.recipients.get(id);
    return row && row.accountId === accountId ? row : null;
  }

  async markSendingInternal(
    accountId: string,
    recipientId: string,
  ): Promise<boolean> {
    const row = this.recipientOf(accountId, recipientId);
    if (!row || !LEFT.includes(row.status)) return false;
    if (this.campaigns.get(row.campaignId)?.status !== "SENDING") return false;
    row.status = "SENDING";
    row.attempts += 1;
    row.updatedAt = new Date();
    return true;
  }

  async leaveInFlightInternal(
    accountId: string,
    recipientId: string,
  ): Promise<void> {
    const row = this.recipientOf(accountId, recipientId);
    if (row?.status !== "SENDING") return;
    row.attempts = Math.max(0, row.attempts - 1);
    row.updatedAt = new Date();
  }

  async settleInternal(
    accountId: string,
    recipientId: string,
    settlement: SendSettlement,
  ): Promise<void> {
    const row = this.recipientOf(accountId, recipientId);
    if (!row) return;
    if (settlement.status === "SENT") {
      // As the database: a row a webhook moved on keeps its status.
      if (LEFT.includes(row.status)) {
        row.status = "SENT";
        row.email = settlement.email;
        row.error = null;
      }
      row.providerEmailId ??= settlement.providerEmailId;
      row.sentAt ??= settlement.at;
      row.updatedAt = new Date();
      return;
    }
    if (!LEFT.includes(row.status)) return;
    row.status = settlement.status;
    row.updatedAt = new Date();
    if (settlement.status === "QUEUED") {
      row.attempts = Math.max(0, row.attempts - 1);
    } else {
      row.error = settlement.error;
    }
  }

  async pauseSendingInternal(
    accountId: string,
    reason: EmailCampaignPauseReason,
  ): Promise<number> {
    return this.pauseAll(accountId, ["SENDING"], reason);
  }

  async unsubscribeTargetInternal(
    recipientId: string,
  ): Promise<UnsubscribeTarget | null> {
    const row = this.recipients.get(recipientId);
    if (!row) return null;
    return {
      accountId: row.accountId,
      contactId: row.contactId,
      email: row.email,
      fromName: this.connections?.rows.get(row.accountId)?.fromName ?? null,
    };
  }

  async markUnsubscribedInternal(
    accountId: string,
    recipientId: string,
    at: Date,
  ): Promise<void> {
    const row = this.recipientOf(accountId, recipientId);
    if (row && !row.unsubscribedAt) row.unsubscribedAt = at;
  }

  async completeFinishedInternal(
    accountId: string,
    now: Date,
  ): Promise<number> {
    let count = 0;
    for (const row of this.sendingOf(accountId)) {
      const left = [...this.recipients.values()].some(
        (r) => r.campaignId === row.id && LEFT.includes(r.status),
      );
      if (!left) {
        row.status = "COMPLETED";
        row.completedAt = now;
        count++;
      }
    }
    return count;
  }
}
