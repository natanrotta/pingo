import type {
  EmailSuppressionReason,
  IEmailSuppressionsRepository,
} from "@modules/email-marketing/domain/repository/email-suppressions-repository.interface";

export interface SuppressionRow {
  accountId: string;
  email: string;
  reason: EmailSuppressionReason;
  sourceRecipientId: string | null;
  createdAt: Date;
}

/** The suppression list in memory, one row per account and address. */
export class InMemoryEmailSuppressionsRepository implements IEmailSuppressionsRepository {
  readonly rows = new Map<string, SuppressionRow>();

  async findSuppressed(
    accountId: string,
    emails: string[],
  ): Promise<Set<string>> {
    return new Set(
      emails
        .map((email) => email.toLowerCase())
        .filter((email) => this.rows.has(`${accountId}:${email}`)),
    );
  }

  async suppressInternal(
    accountId: string,
    email: string,
    reason: EmailSuppressionReason,
    sourceRecipientId: string | null,
  ): Promise<void> {
    const key = `${accountId}:${email.toLowerCase()}`;
    if (this.rows.has(key)) return;
    this.rows.set(key, {
      accountId,
      email: email.toLowerCase(),
      reason,
      sourceRecipientId,
      createdAt: new Date(),
    });
  }
}
