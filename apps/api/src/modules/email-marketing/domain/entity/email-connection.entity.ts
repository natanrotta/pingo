import {
  EMAIL_WEBHOOK_PROBLEMS,
  type EmailConnectionDTO,
  type EmailConnectionStatus,
  type EmailDeliverabilityAlertDTO,
  type EmailWebhookProblem,
  type EmailWebhookStatusDTO,
} from "@pingo/shared-types";

/** MillionSend's last deliverability event, without its date. */
export type EmailDeliverabilityAlert = Omit<EmailDeliverabilityAlertDTO, "at">;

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
  /** The sends a day Pingo makes, 1 to `planDailyLimit`. */
  dailyLimit: number;
  /** The MillionSend plan's daily quota. */
  planDailyLimit: number;
  status: EmailConnectionStatus;
  pausedReason: string | null;
  /** MillionSend said the day's quota is over: nothing is sent before. */
  quotaResetsAt: Date | null;
  /** Pingo's webhook at MillionSend (its secret is never here). */
  webhookId: string | null;
  webhookRegisteredAt: Date | null;
  /** `EmailWebhookProblem`, with `:<MillionSend's name>` when it refused. */
  webhookError: string | null;
  lastEventAt: Date | null;
  deliverabilityAlert: EmailDeliverabilityAlert | null;
  deliverabilityAlertAt: Date | null;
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

  get planDailyLimit(): number {
    return this.props.planDailyLimit;
  }

  get status(): EmailConnectionStatus {
    return this.props.status;
  }

  get quotaResetsAt(): Date | null {
    return this.props.quotaResetsAt;
  }

  get providerDomainId(): string {
    return this.props.providerDomainId;
  }

  get webhookId(): string | null {
    return this.props.webhookId;
  }

  private webhookStatus(url: string | null): EmailWebhookStatusDTO {
    const [code, reason] = (this.props.webhookError ?? "").split(":", 2);
    const problem = (EMAIL_WEBHOOK_PROBLEMS as readonly string[]).includes(
      code ?? "",
    )
      ? (code as EmailWebhookProblem)
      : null;
    return {
      url,
      registeredAt: this.props.webhookId
        ? (this.props.webhookRegisteredAt?.toISOString() ?? null)
        : null,
      lastEventAt: this.props.lastEventAt?.toISOString() ?? null,
      problem,
      problemReason: problem ? (reason ?? null) : null,
    };
  }

  /** `webhookUrl`: where MillionSend delivers this connection's events
   *  (`null` when the API's public address cannot be reached). */
  public toDTO(webhookUrl: string | null): EmailConnectionDTO {
    return {
      apiKeyLast4: this.props.apiKeyLast4,
      fromName: this.props.fromName,
      fromEmail: this.props.fromEmail,
      replyTo: this.props.replyTo,
      domain: this.props.domain,
      domainVerifiedAt: this.props.domainVerifiedAt?.toISOString() ?? null,
      dailyLimit: this.props.dailyLimit,
      planDailyLimit: this.props.planDailyLimit,
      status: this.props.status,
      pausedReason: this.props.pausedReason,
      webhook: this.webhookStatus(webhookUrl),
      deliverabilityAlert:
        this.props.deliverabilityAlert && this.props.deliverabilityAlertAt
          ? {
              ...this.props.deliverabilityAlert,
              at: this.props.deliverabilityAlertAt.toISOString(),
            }
          : null,
      createdAt: this.props.createdAt.toISOString(),
      updatedAt: this.props.updatedAt.toISOString(),
    };
  }
}
