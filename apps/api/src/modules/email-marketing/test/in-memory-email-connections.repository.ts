import {
  EmailConnection,
  type EmailConnectionProps,
} from "@modules/email-marketing/domain/entity/email-connection.entity";
import type {
  EmailConnectionCheck,
  EmailSenderChanges,
  IEmailConnectionsRepository,
  SaveEmailConnectionData,
} from "@modules/email-marketing/domain/repository/email-connections-repository.interface";

export interface ConnectionRow extends EmailConnectionProps {
  /** Stands for the sealed key: `null` is one that no longer opens. */
  apiKey: string | null;
  sendRetryAt: Date | null;
  lastServedAt: Date | null;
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
      status: "ACTIVE",
      pausedReason: null,
      quotaResetsAt: null,
      sendRetryAt: null,
      lastServedAt: null,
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
    return this.seed({
      ...(existing ? { id: existing.id, createdAt: existing.createdAt } : {}),
      accountId,
      ...data,
      apiKeyLast4: data.apiKey.slice(-4),
      domainVerifiedAt: new Date(),
      status: "ACTIVE",
      pausedReason: null,
      quotaResetsAt: null,
      sendRetryAt: null,
      updatedAt: new Date(),
    });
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
    return new EmailConnection(row);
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
    if (check.dailyLimit !== undefined) row.dailyLimit = check.dailyLimit;
    if (check.domainVerified !== undefined) {
      row.domainVerifiedAt = check.domainVerified ? new Date() : null;
    }
    return new EmailConnection(row);
  }

  async delete(accountId: string): Promise<boolean> {
    return this.rows.delete(accountId);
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
