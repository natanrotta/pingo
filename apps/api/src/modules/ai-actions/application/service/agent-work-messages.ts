import { inject, injectable } from "tsyringe";
import { MAX_WORK_EVENTS } from "@pingo/shared-types";
import type {
  AccountEventMessage,
  ActionDecidedMessage,
  AgentQueueMessage,
  PlatformFeature,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAccountEventFeedRepository } from "@modules/activity/domain/repository/account-event-feed-repository.interface";
import { toEventMessage } from "@modules/activity/domain/value-object/event-message";
import { EventReader } from "@modules/activity/domain/value-object/event-reader";
import type { AiAction } from "@modules/ai-actions/domain/entity/ai-action.entity";
import type {
  AgentQueueRef,
  IAgentWorksRepository,
} from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import type {
  WaitingWork,
  WorkSubject,
} from "@modules/ai-actions/domain/value-object/agent-dispatch";

/** How the request ended: what a person answered, once it ran, or that nobody
 *  did in time. Null while there is nothing to tell; one that stopped midway
 *  is told when a person says how it went. */
export const decisionOf = (
  action: AiAction,
): ActionDecidedMessage["data"]["decision"] | null => {
  const { status, decidedAt } = action;
  if (status === "expired") return "expired";
  if (!decidedAt) return null;
  if (status === "refused") return "refused";
  return status === "executed" || status === "failed" ? "approved" : null;
};

/** The records all of it is about; null when there is none, or not only one:
 *  of a mass operation, for one, only the pipeline may be the same. What did
 *  not fit in the work is not known, and then only its own subject is. */
const recordsOf = (
  { type, id }: WorkSubject,
  events: readonly AccountEventMessage[],
  isWhole: boolean,
) => {
  const the = (key: "contactId" | "dealId" | "pipelineId" | "chatId") => {
    if (key === `${type}Id`) return id;
    const [only, ...others] = new Set(events.map(({ data }) => data[key]));
    return isWhole && others.length === 0 ? (only ?? null) : null;
  };
  return {
    contactId: the("contactId"),
    dealId: the("dealId"),
    pipelineId: the("pipelineId"),
    chatId: the("chatId"),
  };
};

/** The body of a work, the same by webhook and by `work_next`. */
@injectable()
export class AgentWorkMessages {
  constructor(
    @inject(DI_TOKENS.AgentWorksRepository)
    private readonly works: IAgentWorksRepository,
    @inject(DI_TOKENS.AccountEventFeedRepository)
    private readonly events: IAccountEventFeedRepository,
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
  ) {}

  async of(
    queue: AgentQueueRef,
    { id: workId, subject, eventCount, eventTypes }: WaitingWork,
    modules: readonly PlatformFeature[],
  ): Promise<AgentQueueMessage> {
    const { accountId, agentId } = queue;
    if (subject.type === "action") {
      const action = await this.actions.findById(accountId, subject.id);
      const decided = action && this.decided(workId, action);
      if (decided) return decided;
    }
    // A mixed batch may start with 50 events hidden from this connection.
    // Page the authorized projection before applying the envelope limit.
    const page =
      eventCount > MAX_WORK_EVENTS
        ? await this.works.eventPage(queue, workId, 0, MAX_WORK_EVENTS, modules)
        : null;
    const ids = page?.ids ?? (await this.works.eventIds(queue, workId));
    const reader = new EventReader(modules);
    const found = await this.events.findByIds(accountId, ids);
    const events = found
      .filter((event) => reader.reads(event))
      .map((event) => toEventMessage(event, event.seq));
    // Retention can remove a linked event between the two reads. Count
    // missing rows, but never disclose events hidden by the reader's modules.
    const moreEvents = Math.max(
      0,
      (page?.remaining ?? eventCount) - found.length,
    );
    return {
      eventId: workId,
      type: "agent.work",
      timestamp: new Date().toISOString(),
      data: {
        workId,
        agentId,
        eventTypes: eventTypes.filter((type) => reader.types.includes(type)),
        ...recordsOf(subject, events, moreEvents === 0),
        subject,
        events,
        moreEvents,
      },
    };
  }

  /** What `action.decided` always was, and the work it now is. */
  private decided(
    workId: string,
    action: AiAction,
  ): ActionDecidedMessage | null {
    const decision = decisionOf(action);
    if (!decision) return null;
    const row = action.toJSON();
    const failed = row.status === "failed";
    const occurredAt = (action.decidedAt ?? action.expiresAt).toISOString();
    return {
      // The same on every attempt: the receiver tells a repeat by it.
      eventId: `${action.id}:decided`,
      type: "action.decided",
      timestamp: occurredAt,
      data: {
        workId,
        agentId: action.agentId,
        eventTypes: ["action.decided"],
        actionId: action.id,
        actionType: row.kind,
        decision,
        decidedVia: row.decidedVia,
        adjust: decision === "refused" && row.decisionReason !== null,
        reason: row.decisionReason,
        result: decision !== "approved" ? null : failed ? "failed" : "executed",
        error: failed ? row.error : null,
        chatId: row.chatId,
        dealId: row.dealId,
        contactId: row.contactId,
        campaignId: row.campaignId,
        pipelineId: row.pipelineId,
        occurredAt,
      },
    };
  }
}
