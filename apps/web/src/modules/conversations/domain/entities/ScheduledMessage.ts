import type {
  ScheduledMessageDTO,
  ScheduledMessageStatus as ScheduledMessageStatusDTO,
} from "@pingo/shared-types";

/** A text held for a chat until its time. */
export type ScheduledMessage = ScheduledMessageDTO;
export type ScheduledMessageStatus = ScheduledMessageStatusDTO;

/** What "Agendar mensagem" asks for. `scheduledAt` is an ISO instant. */
export interface ScheduledMessageDraft {
  body: string;
  scheduledAt: string;
  /** Called off when the person answers before its time. */
  cancelOnReply: boolean;
}
