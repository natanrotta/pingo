import {
  NoticeSettings,
  type NoticeSettingsProps,
} from "@modules/ai-actions/domain/entity/notice-settings.entity";
import type {
  INoticeSettingsRepository,
  NoticePreferences,
  NoticeVerification,
} from "@modules/ai-actions/domain/repository/notice-settings-repository.interface";

const props = (settings: NoticeSettings): NoticeSettingsProps => ({
  ...(settings as unknown as { props: NoticeSettingsProps }).props,
});

const defined = <T extends object>(value: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as Partial<T>;

/** In-memory notice settings for specs: one row per account, as the table. */
export class InMemoryNoticeSettingsRepository implements INoticeSettingsRepository {
  private readonly rows = new Map<string, NoticeSettingsProps>();

  /** Adds or changes the row of an account with any state. */
  seed(accountId: string, changes: Partial<NoticeSettingsProps> = {}): void {
    this.rows.set(accountId, { ...this.row(accountId), ...changes });
  }

  private row(accountId: string): NoticeSettingsProps {
    return this.rows.get(accountId) ?? props(NoticeSettings.empty(accountId));
  }

  async find(accountId: string): Promise<NoticeSettings | null> {
    const row = this.rows.get(accountId);
    return row ? new NoticeSettings({ ...row }) : null;
  }

  async savePreferences(
    accountId: string,
    preferences: NoticePreferences,
  ): Promise<NoticeSettings> {
    this.seed(accountId, defined(preferences) as Partial<NoticeSettingsProps>);
    return new NoticeSettings({ ...this.row(accountId) });
  }

  async startVerification(
    accountId: string,
    verification: NoticeVerification,
  ): Promise<NoticeSettings> {
    this.seed(accountId, {
      pendingPhone: verification.pendingPhone,
      verifyCodeHash: verification.codeHash,
      verifyExpiresAt: verification.expiresAt,
      verifySentAt: verification.sentAt,
      verifyAttempts: 0,
    });
    return new NoticeSettings({ ...this.row(accountId) });
  }

  async countCodeAttempt(accountId: string): Promise<number> {
    const row = this.rows.get(accountId);
    if (!row) return 0;
    row.verifyAttempts += 1;
    return row.verifyAttempts;
  }

  async confirmPhone(
    accountId: string,
    { codeHash, userId, now }: { codeHash: string; userId: string; now: Date },
  ): Promise<boolean> {
    const row = this.rows.get(accountId);
    if (
      !row?.pendingPhone ||
      row.verifyCodeHash !== codeHash ||
      !row.verifyExpiresAt ||
      row.verifyExpiresAt <= now
    ) {
      return false;
    }
    this.seed(accountId, {
      phone: row.pendingPhone,
      phoneVerifiedAt: now,
      userId,
      pendingPhone: null,
      verifyCodeHash: null,
      verifyExpiresAt: null,
      verifyAttempts: 0,
    });
    return true;
  }

  async moveReplyCursor(
    accountId: string,
    from: number,
    to: number,
  ): Promise<boolean> {
    const row = this.rows.get(accountId);
    if (!row || row.replyCursor !== from) return false;
    row.replyCursor = to;
    return true;
  }

  async resetReplyCursor(accountId: string): Promise<void> {
    const row = this.rows.get(accountId);
    if (row) row.replyCursor = 0;
  }
}
