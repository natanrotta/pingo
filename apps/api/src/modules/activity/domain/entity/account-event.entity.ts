import type {
  AccountEventDTO,
  AccountEventPayloads,
  AccountEventType,
  AssigneeDTO,
} from "@pingo/shared-types";
import type { AssigneeTarget, ChangeOrigin } from "../value-object/actor";

/** What an event is about, and who had it right after. */
export interface EventSubject {
  dealId?: string | null;
  pipelineId?: string | null;
  contactId?: string | null;
  chatId?: string | null;
  campaignId?: string | null;
  assignee?: AssigneeTarget;
}

/** What happened, with the names of the moment. */
export type AccountEventFact = {
  [Type in AccountEventType]: {
    type: Type;
    payload: AccountEventPayloads[Type];
  };
}[AccountEventType];

/** Something that happened, complete: nothing is read back to write it. */
export type NewAccountEvent = AccountEventFact &
  EventSubject & {
    accountId: string;
    origin: ChangeOrigin;
    /** Default: now. */
    occurredAt?: Date;
  };

export interface AccountEventProps {
  id: string;
  accountId: string;
  type: AccountEventType;
  dealId: string | null;
  contactId: string | null;
  origin: ChangeOrigin;
  payload: AccountEventPayloads[AccountEventType];
  occurredAt: Date;
  /** By name: null for Pingo or the contact, and for a user gone for good. */
  author: AssigneeDTO | null;
  pipelineName: string | null;
}

/** One line of the account's log, as a history reads it. */
export class AccountEvent {
  constructor(private readonly props: AccountEventProps) {}

  get id(): string {
    return this.props.id;
  }

  get type(): AccountEventType {
    return this.props.type;
  }

  public toJSON(): AccountEventDTO {
    const { id, type, author, origin, pipelineName, payload, occurredAt } =
      this.props;
    return {
      id,
      type,
      actor: author,
      source: origin.source,
      aiActionId: origin.aiActionId ?? null,
      pipelineName,
      payload,
      occurredAt: occurredAt.toISOString(),
      // The type and its payload were paired by who recorded the event.
    } as AccountEventDTO;
  }
}
