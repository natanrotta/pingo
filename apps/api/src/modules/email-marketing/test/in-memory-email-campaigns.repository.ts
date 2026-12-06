import { randomUUID } from "node:crypto";
import {
  EMAIL_AB_LABELS,
  type EmailAbLabel,
  type EmailCampaignPauseReason,
  type EmailCampaignStatus,
  type EmailRecipientStatus,
} from "@pingo/shared-types";
import {
  emailAbContactConflict,
  emailAbTestFull,
  emailCampaignInvalidState,
} from "@modules/email-marketing/application/service/email-errors";
import { emptyCampaignTally } from "@modules/email-marketing/domain/value-object/email-campaign-metrics";
import {
  EmailCampaign,
  emptyCampaignCounts,
  type EmailCampaignCopy,
} from "@modules/email-marketing/domain/entity/email-campaign.entity";
import { EmailRecipient } from "@modules/email-marketing/domain/entity/email-recipient.entity";
import type {
  AbTaken,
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
  StrandedAccount,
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
  abTest: { id: string; name: string; label: EmailAbLabel } | null;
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
  abGroupId: string | null;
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
 * Campaigns, recipients and the sending loop's claims in memory, with the
 * database's rules: one contact per test, one letter per variation, the
 * account's lock. Recipient ids grow in order, so a page is stable.
 */
export class InMemoryEmailCampaignsRepository
  implements IEmailCampaignsRepository, IEmailSendsRepository
{
  readonly campaigns = new Map<string, CampaignRow>();
  readonly recipients = new Map<string, RecipientRow>();
  /** The accounts whose lease is taken. */
  readonly locks = new Set<string>();
  private sequence = 0;
  private clock = Date.parse("2026-01-01T12:00:00Z");
  private served = 0;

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

  /** Puts `recipients` in the campaign, as the unique indexes allow. */
  private place(row: CampaignRow, recipients: RecipientData[]): void {
    const others = [...this.recipients.values()].filter(
      (r) =>
        row.abTest !== null &&
        r.abGroupId === row.abTest.id &&
        r.campaignId !== row.id,
    );
    const conflicting = recipients.filter((recipient) =>
      others.some((other) => other.contactId === recipient.contactId),
    ).length;
    if (conflicting > 0) throw emailAbContactConflict(conflicting);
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
        abGroupId: row.abTest?.id ?? null,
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

  async findById(accountId: string, id: string): Promise<EmailCampaign | null> {
    const row = this.of(accountId, id);
    return row ? this.toEntity(row) : null;
  }

  async findVariations(
    accountId: string,
    abTestId: string,
  ): Promise<EmailCampaign[]> {
    return [...this.campaigns.values()]
      .filter(
        (row) => row.accountId === accountId && row.abTest?.id === abTestId,
      )
      .sort((a, b) =>
        (a.abTest?.label ?? "").localeCompare(b.abTest?.label ?? ""),
      )
      .map((row) => this.toEntity(row));
  }

  async create(
    accountId: string,
    data: CreateEmailCampaignData,
  ): Promise<EmailCampaign> {
    let abTest: CampaignRow["abTest"] = null;
    if (data.abTest) {
      const taken = [...this.campaigns.values()]
        .filter((row) => row.abTest?.id === data.abTest?.id)
        .map((row) => row.abTest?.label);
      const label = EMAIL_AB_LABELS.find((l) => !taken.includes(l));
      if (!label) throw emailAbTestFull();
      abTest = { ...data.abTest, label };
    }
    const now = this.tick();
    const row: CampaignRow = {
      id: randomUUID(),
      accountId,
      name: data.name,
      templateId: data.templateId,
      copy: data.copy,
      abTest,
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

  async rescheduleTest(
    accountId: string,
    abTestId: string,
    scheduledAt: Date,
  ): Promise<number> {
    let count = 0;
    for (const row of this.campaigns.values()) {
      if (
        row.accountId === accountId &&
        row.abTest?.id === abTestId &&
        row.status === "SCHEDULED"
      ) {
        row.scheduledAt = scheduledAt;
        count++;
      }
    }
    return count;
  }

  async replaceTestAudiences(
    accountId: string,
    audiences: Map<string, RecipientData[]>,
  ): Promise<void> {
    const rows = [...audiences.keys()].map((id) => this.of(accountId, id));
    for (const row of rows) {
      if (!row || row.status !== "DRAFT") {
        throw emailCampaignInvalidState(row?.status ?? "CANCELED");
      }
    }
    // Emptied first, so contacts can move between the drafts.
    for (const row of rows) if (row) this.place(row, []);
    for (const row of rows)
      if (row) this.place(row, audiences.get(row.id) ?? []);
  }

  async renameTest(
    accountId: string,
    abTestId: string,
    name: string,
  ): Promise<number> {
    let count = 0;
    for (const row of this.campaigns.values()) {
      if (row.accountId === accountId && row.abTest?.id === abTestId) {
        row.abTest = { ...row.abTest, name };
        count++;
      }
    }
    return count;
  }

  async findTaken(
    accountId: string,
    abTestId: string,
    contactIds: string[],
    except: string[],
  ): Promise<AbTaken[]> {
    return [...this.recipients.values()].flatMap((r) => {
      const label = this.campaigns.get(r.campaignId)?.abTest?.label;
      return r.accountId === accountId &&
        r.abGroupId === abTestId &&
        !except.includes(r.campaignId) &&
        contactIds.includes(r.contactId) &&
        label
        ? [{ contactId: r.contactId, label }]
        : [];
    });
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
          (query.engaged !== "opened" || r.openedAt !== null) &&
          (query.engaged !== "clicked" || r.clickedAt !== null) &&
          (!query.after || r.id > query.after),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    const page = rows.slice(0, query.limit);
    return {
      recipients: page.map((r) => new EmailRecipient(r)),
      next: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
    };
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
      if (r.status === "QUEUED") r.abGroupId = null;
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

  async promoteDueInternal(now: Date, limit: number): Promise<number> {
    const due = [...this.campaigns.values()]
      .filter(
        (row) =>
          row.status === "SCHEDULED" &&
          row.scheduledAt !== null &&
          row.scheduledAt <= now,
      )
      .slice(0, limit);
    for (const row of due) {
      row.status = "SENDING";
      row.startedAt = now;
    }
    return due.length;
  }

  private accountsWithSending(): string[] {
    return [
      ...new Set(
        [...this.campaigns.values()]
          .filter((row) => row.status === "SENDING")
          .map((row) => row.accountId),
      ),
    ];
  }

  async accountsReadyInternal(
    now: Date,
    dayStart: Date,
    limit: number,
  ): Promise<string[]> {
    const ready: ConnectionRow[] = [];
    for (const accountId of this.accountsWithSending()) {
      const c = this.connections?.rows.get(accountId);
      if (
        !c ||
        c.status !== "ACTIVE" ||
        (c.quotaResetsAt && c.quotaResetsAt > now) ||
        (c.sendRetryAt && c.sendRetryAt > now) ||
        this.locks.has(accountId) ||
        (await this.countSentSince(accountId, dayStart)) >= c.dailyLimit
      ) {
        continue;
      }
      ready.push(c);
    }
    return ready
      .sort(
        (a, b) =>
          (a.lastServedAt?.getTime() ?? -1) -
            (b.lastServedAt?.getTime() ?? -1) ||
          a.accountId.localeCompare(b.accountId),
      )
      .slice(0, limit)
      .map((c) => c.accountId);
  }

  async accountsStrandedInternal(limit: number): Promise<StrandedAccount[]> {
    return this.accountsWithSending()
      .flatMap((accountId): StrandedAccount[] => {
        const status = this.connections?.rows.get(accountId)?.status;
        if (status === "ACTIVE") return [];
        return [
          {
            accountId,
            reason:
              status === "INVALID"
                ? "connection_invalid"
                : status === "PAUSED"
                  ? "connection_paused"
                  : "disconnected",
          },
        ];
      })
      .slice(0, limit);
  }

  async withAccountLeaseInternal<T>(
    accountId: string,
    _leaseMs: number,
    run: () => Promise<T>,
  ): Promise<{ acquired: true; value: T } | { acquired: false }> {
    if (this.locks.has(accountId)) return { acquired: false };
    this.locks.add(accountId);
    const connection = this.connections?.rows.get(accountId);
    if (connection) {
      this.served += 1;
      connection.lastServedAt = new Date(this.served);
    }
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
