import type { AiNoticeType } from "@pingo/shared-types";

/** How long a verification code can be confirmed. */
export const NOTICE_CODE_TTL_MS = 10 * 60_000;
/** Wrong codes before a new one must be asked for. */
export const NOTICE_CODE_MAX_ATTEMPTS = 5;
/** The wait between two codes sent by the same account. */
export const NOTICE_CODE_RESEND_MS = 60_000;

export interface NoticeSettingsProps {
  accountId: string;
  /** Verified: digits, as WhatsApp addresses the number. */
  phone: string | null;
  phoneVerifiedAt: Date | null;
  /** Who verified it: an answer from the number decides as this user. */
  userId: string | null;
  pendingPhone: string | null;
  /** A keyed hash: the code itself is never stored. */
  verifyCodeHash: string | null;
  verifyExpiresAt: Date | null;
  verifySentAt: Date | null;
  verifyAttempts: number;
  approvalsOn: boolean;
  handoffsOn: boolean;
  /** Null: the default of the account's language. */
  body: string | null;
  yesWord: string | null;
  noWord: string | null;
  /** The last event of the notifier whose answers were read. */
  replyCursor: number;
}

export type NoticeCodeState = "none" | "expired" | "locked" | "open";

/** The WhatsApp notices of an account: who gets them, which, and how they read. */
export class NoticeSettings {
  constructor(private readonly props: NoticeSettingsProps) {}

  /** An account that never opened Configurações › Aprovações. */
  static empty(accountId: string): NoticeSettings {
    return new NoticeSettings({
      accountId,
      phone: null,
      phoneVerifiedAt: null,
      userId: null,
      pendingPhone: null,
      verifyCodeHash: null,
      verifyExpiresAt: null,
      verifySentAt: null,
      verifyAttempts: 0,
      approvalsOn: true,
      handoffsOn: true,
      body: null,
      yesWord: null,
      noWord: null,
      replyCursor: 0,
    });
  }

  get accountId(): string {
    return this.props.accountId;
  }

  get phone(): string | null {
    return this.props.phone;
  }

  get phoneVerifiedAt(): Date | null {
    return this.props.phoneVerifiedAt;
  }

  get userId(): string | null {
    return this.props.userId;
  }

  get pendingPhone(): string | null {
    return this.props.pendingPhone;
  }

  get verifyCodeHash(): string | null {
    return this.props.verifyCodeHash;
  }

  get verifyExpiresAt(): Date | null {
    return this.props.verifyExpiresAt;
  }

  get approvalsOn(): boolean {
    return this.props.approvalsOn;
  }

  get handoffsOn(): boolean {
    return this.props.handoffsOn;
  }

  get body(): string | null {
    return this.props.body;
  }

  get yesWord(): string | null {
    return this.props.yesWord;
  }

  get noWord(): string | null {
    return this.props.noWord;
  }

  get replyCursor(): number {
    return this.props.replyCursor;
  }

  /**
   * Whether this kind of notice goes out: only to a verified number, and only
   * with its switch on. A failure is news of a request, so it follows the
   * switch of the approvals.
   */
  wants(type: AiNoticeType): boolean {
    if (!this.props.phone) return false;
    return type === "handoff" ? this.props.handoffsOn : this.props.approvalsOn;
  }

  /** Whether a code typed now can still be right. */
  codeState(now: Date): NoticeCodeState {
    const { pendingPhone, verifyCodeHash, verifyExpiresAt } = this.props;
    if (!pendingPhone || !verifyCodeHash || !verifyExpiresAt) return "none";
    if (verifyExpiresAt <= now) return "expired";
    if (this.props.verifyAttempts >= NOTICE_CODE_MAX_ATTEMPTS) return "locked";
    return "open";
  }

  /** When another code may be sent; null when it may now. */
  nextCodeAt(now: Date): Date | null {
    const { verifySentAt } = this.props;
    if (!verifySentAt) return null;
    const next = new Date(verifySentAt.getTime() + NOTICE_CODE_RESEND_MS);
    return next > now ? next : null;
  }
}
