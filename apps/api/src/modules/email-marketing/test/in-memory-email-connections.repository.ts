import {
  EmailConnection,
  type EmailConnectionProps,
} from "@modules/email-marketing/domain/entity/email-connection.entity";
import type {
  EmailConnectionCheck,
  EmailSenderChanges,
  EmailWebhookReceiver,
  EmailWebhookRegistration,
  IEmailConnectionsRepository,
  SaveEmailConnectionData,
} from "@modules/email-marketing/domain/repository/email-connections-repository.interface";

export interface ConnectionRow extends EmailConnectionProps {
  /** Stands for the sealed key: `null` is one that no longer opens. */
  apiKey: string | null;
  sendRetryAt: Date | null;
  lastServedAt: Date | null;
  /** Stands for the sealed webhook secret: `null` is none, or one that no
   *  longer opens. */
  webhookSecret: string | null;
}

type Row = ConnectionRow;

/** In-memory connections for specs, one per account. */
export class InMemoryEmailConnectionsRepository implements IEmailConnectionsRepository {
  readonly rows = new Map<string, Row>();

  seed(overrides: Partial<Row> = {}): EmailConnection {
    const now = new Date("2026-01-01T12:00:00Z");
    const row: Row = {
      id: `connection-${this.rows.size + 1}`,
      accountId: "account-1",
      apiKey: "ms_stored_key_9f3a",
      apiKeyLast4: "9f3a",
      fromName: "Cuidda",
      fromEmail: "contato@cuidda.digital",
      replyTo: null,
      domain: "cuidda.digital",
      providerDomainId: "domain-1",
      domainVerifiedAt: now,
      dailyLimit: 100,
      planDailyLimit: 100,
      status: "ACTIVE",
      pausedReason: null,
      quotaResetsAt: null,
      sendRetryAt: null,
      lastServedAt: null,
      webhookId: null,
      webhookSecret: null,
      webhookRegisteredAt: null,
      webhookError: null,
      lastEventAt: null,
      deliverabilityAlert: null,
      deliverabilityAlertAt: null,
      createdAt: now,
      updatedAt: now,
      ...overrides,
    };
    this.rows.set(row.accountId, row);
    return new EmailConnection(row);
  }

  async find(accountId: string): Promise<EmailConnection | null> {
    const row = this.rows.get(accountId);
    return row ? new EmailConnection(row) : null;
  }

  /** As the database: the user's limit never goes above the plan's. */
  private clamp(row: Row): EmailConnection {
    row.dailyLimit = Math.min(row.dailyLimit, row.planDailyLimit);
    return new EmailConnection(row);
  }

  async findWithKey(accountId: string) {
    const row = this.rows.get(accountId);
    return row
      ? { connection: new EmailConnection(row), apiKey: row.apiKey }
      : null;
  }

  async save(
    accountId: string,
    data: SaveEmailConnectionData,
  ): Promise<EmailConnection> {
    const existing = this.rows.get(accountId);
    const saved = this.seed({
      ...(existing
        ? {
            id: existing.id,
            createdAt: existing.createdAt,
            webhookId: existing.webhookId,
            webhookSecret: existing.webhookSecret,
            webhookRegisteredAt: existing.webhookRegisteredAt,
            webhookError: existing.webhookError,
            lastEventAt: existing.lastEventAt,
          }
        : {}),
      accountId,
      ...data,
      dailyLimit: existing?.dailyLimit ?? data.planDailyLimit,
      apiKeyLast4: data.apiKey.slice(-4),
      domainVerifiedAt: new Date(),
      status: "ACTIVE",
      pausedReason: null,
      quotaResetsAt: null,
      sendRetryAt: null,
      updatedAt: new Date(),
    });
    return this.clamp(this.rows.get(saved.accountId) as Row);
  }

  async updateSender(
    accountId: string,
    changes: EmailSenderChanges,
  ): Promise<EmailConnection | null> {
    const row = this.rows.get(accountId);
    if (!row) return null;
    const defined = Object.fromEntries(
      Object.entries(changes).filter(([, value]) => value !== undefined),
    );
    Object.assign(
      row,
      defined,
      changes.domain ? { domainVerifiedAt: new Date() } : {},
    );
    return this.clamp(row);
  }

  async recordCheck(
    accountId: string,
    check: EmailConnectionCheck,
  ): Promise<EmailConnection | null> {
    const row = this.rows.get(accountId);
    if (!row) return null;
    if (check.status !== undefined) {
      row.status = check.status;
      if (check.status === "ACTIVE") {
        row.pausedReason = null;
        row.quotaResetsAt = null;
        row.sendRetryAt = null;
      }
    }
    if (check.planDailyLimit !== undefined) {
      row.planDailyLimit = check.planDailyLimit;
    }
    if (check.domainVerified !== undefined) {
      row.domainVerifiedAt = check.domainVerified ? new Date() : null;
    }
    return this.clamp(row);
  }

  async delete(accountId: string): Promise<boolean> {
    return this.rows.delete(accountId);
  }

  async recordWebhook(
    accountId: string,
    registration: EmailWebhookRegistration,
  ): Promise<EmailConnection | null> {
    const row = this.rows.get(accountId);
    if (!row) return null;
    if ("problem" in registration) {
      row.webhookError = registration.problem;
    } else {
      Object.assign(row, {
        webhookId: registration.id,
        webhookSecret: registration.secret,
        webhookRegisteredAt: registration.at,
        webhookError: null,
      });
    }
    return new EmailConnection(row);
  }

  async findWebhookReceiverInternal(
    connectionId: string,
  ): Promise<EmailWebhookReceiver | null> {
    const row = [...this.rows.values()].find((r) => r.id === connectionId);
    return row ? { accountId: row.accountId, secret: row.webhookSecret } : null;
  }

  async findWithKeyInternal(accountId: string) {
    return this.findWithKey(accountId);
  }

  async markRefusedInternal(
    accountId: string,
    status: "INVALID" | "PAUSED",
    reason: string | null,
  ): Promise<void> {
    const row = this.rows.get(accountId);
    if (!row) return;
    row.status = status;
    row.pausedReason = status === "PAUSED" ? reason : null;
  }

  async pauseQuotaInternal(accountId: string, until: Date): Promise<void> {
    const row = this.rows.get(accountId);
    if (row) row.quotaResetsAt = until;
  }

  async backOffInternal(accountId: string, until: Date): Promise<void> {
    const row = this.rows.get(accountId);
    if (row) row.sendRetryAt = until;
  }
}
