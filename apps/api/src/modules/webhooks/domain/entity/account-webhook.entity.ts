import type {
  AccountEventType,
  AccountWebhookDTO,
  AccountWebhookPauseReason,
} from "@pingo/shared-types";

/** What the secret of a webhook of the account is sealed under. */
export const accountWebhookSecretContext = (id: string): string =>
  `account-webhook:${id}:secret`;

export interface AccountWebhookProps {
  id: string;
  accountId: string;
  url: string;
  sealedSecret: string;
  eventTypes: AccountEventType[];
  pipelineIds: string[];
  /** Its creation, or the end of its last pause. */
  listensSince: Date;
  paused: { at: Date; reason: AccountWebhookPauseReason } | null;
  /** Deliveries given up that can still be sent again. */
  failed: number;
  createdAt: Date;
}

/** One URL of the customer that hears what happens in the account. */
export class AccountWebhook {
  constructor(private readonly props: AccountWebhookProps) {}

  get id(): string {
    return this.props.id;
  }

  get url(): string {
    return this.props.url;
  }

  get sealedSecret(): string {
    return this.props.sealedSecret;
  }

  get pipelineIds(): string[] {
    return this.props.pipelineIds;
  }

  get listensSince(): Date {
    return this.props.listensSince;
  }

  get paused(): AccountWebhookProps["paused"] {
    return this.props.paused;
  }

  /** What happened before it listened, or while it was paused, is not its. */
  listenedAt(moment: Date): boolean {
    return moment >= this.props.listensSince;
  }

  /** Whether it chose this event. The pipelines are a choice among deals: what
   *  is of no pipeline is not filtered, and neither is a chat, which may be of
   *  a contact with a deal in several. */
  chose(type: AccountEventType, pipelineId: string | null): boolean {
    const { eventTypes, pipelineIds } = this.props;
    return (
      eventTypes.includes(type) &&
      (pipelineIds.length === 0 ||
        pipelineId === null ||
        type.startsWith("chat.") ||
        pipelineIds.includes(pipelineId))
    );
  }

  toJSON(): AccountWebhookDTO {
    const { id, url, eventTypes, pipelineIds, paused, failed, createdAt } =
      this.props;
    return {
      id,
      url,
      eventTypes,
      pipelineIds,
      paused: paused && { at: paused.at.toISOString(), reason: paused.reason },
      failed,
      createdAt: createdAt.toISOString(),
    };
  }
}
