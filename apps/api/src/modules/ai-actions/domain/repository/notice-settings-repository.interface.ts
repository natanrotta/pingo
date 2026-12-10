import type { NoticeSettings } from "@modules/ai-actions/domain/entity/notice-settings.entity";

export interface NoticePreferences {
  approvalsOn?: boolean | undefined;
  handoffsOn?: boolean | undefined;
  /** `null` goes back to the default. */
  body?: string | null | undefined;
  yesWord?: string | null | undefined;
  noWord?: string | null | undefined;
}

export interface NoticeVerification {
  pendingPhone: string;
  codeHash: string;
  expiresAt: Date;
  sentAt: Date;
}

/** One row per account, made the first time something is saved. Every method
 *  is scoped by the account (R1). */
export interface INoticeSettingsRepository {
  find(accountId: string): Promise<NoticeSettings | null>;
  savePreferences(
    accountId: string,
    preferences: NoticePreferences,
  ): Promise<NoticeSettings>;
  /** A new code replaces the one before, and its wrong attempts start again. */
  startVerification(
    accountId: string,
    verification: NoticeVerification,
  ): Promise<NoticeSettings>;
  /** One more code tried, right or wrong, counted before it is compared: of
   *  many tries at once, none goes uncounted. Returns how many so far. */
  countCodeAttempt(accountId: string): Promise<number>;
  /**
   * The pending number becomes the verified one, only while `codeHash` is still
   * the code that waits and was not used: of two confirmations at once, one
   * wins (true). The code is gone either way.
   */
  confirmPhone(
    accountId: string,
    data: { codeHash: string; userId: string; now: Date },
  ): Promise<boolean>;
  /** Moves on only from `from`: two readers never both take the same answers. */
  moveReplyCursor(
    accountId: string,
    from: number,
    to: number,
  ): Promise<boolean>;
  /** A new notifier has a new log. */
  resetReplyCursor(accountId: string): Promise<void>;
}
