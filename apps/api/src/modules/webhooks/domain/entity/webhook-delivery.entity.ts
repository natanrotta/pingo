import type {
  AccountWebhookDeliveryDTO,
  WebhookDeliveryDTO,
} from "@pingo/shared-types";
import type {
  AnyDeliveryWork,
  DeliveryWork,
} from "../value-object/delivery-work";
import type { WebhookEvent } from "./webhook-event";

/** What is signed and sent: a device's event, or another body with an id. */
export type DeliveredEvent =
  WebhookEvent | ({ eventId: string } & Record<string, unknown>);

export type EventOf<Work> = Work extends DeliveryWork
  ? WebhookEvent
  : DeliveredEvent;

export interface WebhookDeliveryProps<
  Work extends AnyDeliveryWork = AnyDeliveryWork,
> {
  id: string;
  claimId?: string | null;
  cycle?: number;
  dispatchId?: string | null;
  /** Closed by the reservation statement itself, never authorize another POST. */
  terminalFailure?: string | null;
  /** The line it waits in, which says where it goes. */
  work: Work;
  eventType: string;
  /** null when it cannot be opened any more (the key was changed). */
  event: EventOf<Work> | null;
  attempts: number;
  nextAttemptAt: Date;
  lastStatusCode: number | null;
  lastError: string | null;
  createdAt: Date;
}

type DeliveryJSON<Work> = Work extends DeliveryWork
  ? WebhookDeliveryDTO
  : AccountWebhookDeliveryDTO;

/** One event owed to one URL of the customer. */
export class WebhookDelivery<Work extends AnyDeliveryWork = AnyDeliveryWork> {
  constructor(private readonly props: WebhookDeliveryProps<Work>) {}

  get id(): string {
    return this.props.id;
  }

  get dispatchId() {
    return this.props.dispatchId ?? null;
  }
  get cycle(): number {
    return this.props.cycle ?? 1;
  }

  get terminalFailure(): string | null {
    return this.props.terminalFailure ?? null;
  }

  get claimId(): string | null {
    return this.props.claimId ?? null;
  }

  get work(): Work {
    return this.props.work;
  }

  get eventType(): string {
    return this.props.eventType;
  }

  get event(): EventOf<Work> | null {
    return this.props.event;
  }

  /** Attempts already made, the one in progress included. */
  get attempts(): number {
    return this.props.attempts;
  }

  /** On a claimed delivery this is the end of the lease. */
  get nextAttemptAt(): Date {
    return this.props.nextAttemptAt;
  }

  public toJSON(): DeliveryJSON<Work> {
    const { work } = this.props;
    return {
      id: this.id,
      eventType: this.props.eventType,
      ...("hook" in work && { hook: work.hook }),
      attempts: this.attempts,
      lastStatusCode: this.props.lastStatusCode,
      lastError: this.props.lastError,
      createdAt: this.props.createdAt.toISOString(),
    } as DeliveryJSON<Work>;
  }
}
