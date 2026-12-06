import type {
  EmailConnectionDTO,
  EmailConnectionStatus,
} from "@pingo/shared-types";

/** The key itself is not here: only the repository opens it, for a send or a
 *  check, so no serialization of the connection can carry it. */
export interface EmailConnectionProps {
  id: string;
  accountId: string;
  apiKeyLast4: string;
  fromName: string;
  fromEmail: string;
  replyTo: string | null;
  domain: string;
  providerDomainId: string;
  domainVerifiedAt: Date | null;
  dailyLimit: number;
  status: EmailConnectionStatus;
  pausedReason: string | null;
  /** MillionSend said the day's quota is over: nothing is sent before. */
  quotaResetsAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** The account's MillionSend connection: who its e-mails come from. */
export class EmailConnection {
  constructor(private readonly props: EmailConnectionProps) {}

  get id(): string {
    return this.props.id;
  }

  get accountId(): string {
    return this.props.accountId;
  }

  get fromName(): string {
    return this.props.fromName;
  }

  get fromEmail(): string {
    return this.props.fromEmail;
  }

  get replyTo(): string | null {
    return this.props.replyTo;
  }

  get domain(): string {
    return this.props.domain;
  }

  get dailyLimit(): number {
    return this.props.dailyLimit;
  }

  get status(): EmailConnectionStatus {
    return this.props.status;
  }

  get quotaResetsAt(): Date | null {
    return this.props.quotaResetsAt;
  }

  public toJSON(): EmailConnectionDTO {
    return {
      apiKeyLast4: this.props.apiKeyLast4,
      fromName: this.props.fromName,
      fromEmail: this.props.fromEmail,
      replyTo: this.props.replyTo,
      domain: this.props.domain,
      domainVerifiedAt: this.props.domainVerifiedAt?.toISOString() ?? null,
      dailyLimit: this.props.dailyLimit,
      status: this.props.status,
      pausedReason: this.props.pausedReason,
      createdAt: this.props.createdAt.toISOString(),
      updatedAt: this.props.updatedAt.toISOString(),
    };
  }
}
