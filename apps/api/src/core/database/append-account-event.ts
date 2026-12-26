import { eventPayload } from "@modules/activity/domain/value-object/event-contract";
import { randomUUID } from "node:crypto";
import { Prisma } from "@generated/prisma/client";
import type {
  EventSubject,
  NewAccountEvent,
} from "@modules/activity/domain/entity/account-event.entity";
import type { AssigneeTarget } from "@modules/activity/domain/value-object/actor";

/** Rows of one INSERT: under the parameters Postgres takes. */
const CHUNK = 1000;

/**
 * Adds events to the account's log, in the transaction of the change they
 * tell: one that fails undoes the change. Who writes a contact, a deal or an
 * assignee calls this (or, for many rows at once, inserts the same columns);
 * `account-event-writes.spec.ts` fails when a write has no event.
 */
export async function appendAccountEvents(
  tx: Prisma.TransactionClient,
  events: NewAccountEvent | NewAccountEvent[],
): Promise<void> {
  const now = new Date();
  const rows = [events].flat().map((event) => {
    const { actor, source, aiActionId, batchId } = event.origin;
    const { assignee } = event;
    return {
      id: randomUUID(),
      account_id: event.accountId,
      type: event.type,
      deal_id: event.dealId ?? null,
      pipeline_id: event.pipelineId ?? null,
      contact_id: event.contactId ?? null,
      chat_id: event.chatId ?? null,
      campaign_id: event.campaignId ?? null,
      actor_user_id: actor?.type === "user" ? actor.userId : null,
      actor_agent_id: actor?.type === "agent" ? actor.agentId : null,
      source,
      ai_action_id: aiActionId ?? null,
      batch_id: batchId ?? null,
      assignee_user_id: assignee?.type === "user" ? assignee.userId : null,
      assignee_agent_id: assignee?.type === "agent" ? assignee.agentId : null,
      disposition: eventPayload(event.type, event.payload)
        ? null
        : "quarantined",
      payload: event.payload as Prisma.InputJsonValue,
      occurred_at: event.occurredAt ?? now,
    };
  });
  for (let from = 0; from < rows.length; from += CHUNK) {
    await tx.account_event.createMany({ data: rows.slice(from, from + CHUNK) });
  }
}

export interface AssigneeColumns {
  assignee_user_id: string | null;
  assignee_agent_id: string | null;
}

export const assigneeTargetOf = (row: AssigneeColumns): AssigneeTarget =>
  row.assignee_agent_id
    ? { type: "agent", agentId: row.assignee_agent_id }
    : row.assignee_user_id
      ? { type: "user", userId: row.assignee_user_id }
      : null;

/** What an event about a deal or a chat is about: its contact, its pipeline
 *  and who has it now. A row that is gone leaves only its id. */
export async function eventSubjectOf(
  tx: Prisma.TransactionClient,
  accountId: string,
  { dealId, chatId }: Pick<EventSubject, "dealId" | "chatId">,
): Promise<EventSubject> {
  const assignee = { assignee_user_id: true, assignee_agent_id: true } as const;
  if (dealId) {
    const deal = await tx.deal.findFirst({
      where: { id: dealId, account_id: accountId },
      select: { contact_id: true, pipeline_id: true, ...assignee },
    });
    return {
      dealId,
      chatId,
      ...(deal && {
        contactId: deal.contact_id,
        pipelineId: deal.pipeline_id,
        assignee: assigneeTargetOf(deal),
      }),
    };
  }
  if (!chatId) return {};
  const chat = await tx.chat.findFirst({
    where: { id: chatId, account_id: accountId },
    select: { contact_id: true, ...assignee },
  });
  return {
    chatId,
    ...(chat && {
      contactId: chat.contact_id,
      assignee: assigneeTargetOf(chat),
    }),
  };
}
