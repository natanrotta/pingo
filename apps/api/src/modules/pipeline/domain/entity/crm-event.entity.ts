import type {
  AssigneeDTO,
  DealEventDTO,
  DealEventPayloads,
  DealEventType,
} from "@pingo/shared-types";
import type { ChangeOrigin } from "@modules/ai-actions/domain/value-object/actor";

export interface CrmEventProps {
  /** Given by who records it: also the key of its job. */
  id: string;
  accountId: string;
  dealId: string;
  contactId: string;
  type: DealEventType;
  origin: ChangeOrigin;
  aiActionId: string | null;
  payload: DealEventPayloads[DealEventType];
  occurredAt: Date;
  /** The author by name: only a read of the history knows it. */
  author?: AssigneeDTO | null;
}

/** The payload as the history reads it. The trigger `message_chat_started`
 *  writes `chat_id` in snake case. */
export function crmEventPayload(
  type: DealEventType,
  stored: unknown,
): DealEventPayloads[DealEventType] {
  const payload = (stored ?? {}) as Record<string, unknown>;
  if (type !== "chat_started" || !("chat_id" in payload)) {
    return payload as DealEventPayloads[DealEventType];
  }
  const { chat_id: chatId, ...rest } = payload;
  return { ...rest, chatId } as DealEventPayloads["chat_started"];
}

/** One line of a deal's history, complete when it is recorded: the names of
 *  the moment are in the payload and nothing is read back. */
export class CrmEvent {
  constructor(private readonly props: CrmEventProps) {}

  get id(): string {
    return this.props.id;
  }

  get accountId(): string {
    return this.props.accountId;
  }

  get dealId(): string {
    return this.props.dealId;
  }

  get contactId(): string {
    return this.props.contactId;
  }

  get type(): DealEventType {
    return this.props.type;
  }

  get origin(): ChangeOrigin {
    return this.props.origin;
  }

  get aiActionId(): string | null {
    return this.props.aiActionId;
  }

  get payload(): DealEventPayloads[DealEventType] {
    return this.props.payload;
  }

  get occurredAt(): Date {
    return this.props.occurredAt;
  }

  public toJSON(): DealEventDTO {
    return {
      id: this.id,
      type: this.type,
      actor: this.props.author ?? null,
      source: this.origin.source,
      aiActionId: this.aiActionId,
      payload: this.payload,
      occurredAt: this.occurredAt.toISOString(),
      // The type and its payload were paired by who recorded the event.
    } as DealEventDTO;
  }
}
