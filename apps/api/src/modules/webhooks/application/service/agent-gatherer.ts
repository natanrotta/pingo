import { inject, injectable } from "tsyringe";
import {
  AGENT_EVENT_TYPES,
  type AgentEventType,
  isMessageEvent,
  isScheduledMessageEvent,
  type PlatformFeature,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { AccountEventRecord } from "@modules/activity/domain/value-object/event-message";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import {
  workLine,
  type WorkSubject,
} from "@modules/ai-actions/domain/value-object/agent-dispatch";
import type {
  ContactHolder,
  GatheredWork,
  IAccountEventRelayRepository,
} from "@modules/webhooks/domain/repository/account-event-relay-repository.interface";
import {
  BATCH_QUIET_MS,
  batchOf,
} from "@modules/webhooks/domain/value-object/event-batch";
import type { AppConfig } from "@shared/provider/app-config.interface";

/** The agent has something new to start on. */
const AT_ONCE: readonly AgentEventType[] = [
  "deal.assigned",
  "chat.assigned",
  "handoff.assumed",
  "handoff.closed",
  "lead.received",
  // They waited as long as the device lets them.
  "chats.waiting",
];
/** So that what comes with it goes with it: a deal and its chat, passed on in
 *  one go. */
const AT_ONCE_MS = 2000;

/** An event some agent may be woken by. */
type AgentEvent = AccountEventRecord & { type: AgentEventType };

/** What the events do not say about whose they are. */
interface Audience {
  holders: ContactHolder[];
  askers: Map<string, string>;
}

/** The answer to a request is not here: it is told once the action ran
 *  (`QueueActionWebhookUseCase`). */
const isAgentEvent = (event: AccountEventRecord): event is AgentEvent =>
  event.type !== "action.decided" &&
  (AGENT_EVENT_TYPES as readonly string[]).includes(event.type);

/** The contact itself, or what it did with an e-mail. */
const isAboutContact = (type: AgentEventType): boolean =>
  type.startsWith("contact.") || type.startsWith("email.");

/** Whose it is depends on who has the deals and the chats of the contact. A
 *  message is of who has its chat; with nobody there, of who has a deal. */
const isOfContact = ({ type, subject }: AgentEvent): boolean =>
  isAboutContact(type) ||
  type === "chat.started" ||
  (isMessageEvent(type) && !subject.assignee);

const isHandoff = ({ type }: AgentEvent): boolean =>
  type.startsWith("handoff.");

/** Who refused a request took its chat or its deal. */
const isOfRefusal = ({ type, actor, subject }: AgentEvent): boolean =>
  (type === "deal.assigned" || type === "chat.assigned") &&
  actor?.type === "user" &&
  subject.aiActionId !== null;

/** Everybody talks there: it wakes only who was given the group. */
const isOfGroup = ({ payload }: AgentEvent): boolean =>
  "isGroup" in payload && payload.isGroup === true;

const subjectOf = (event: AgentEvent): WorkSubject | null => {
  const { contactId, dealId, chatId } = event.subject;
  const batchId = batchOf(event);
  if (batchId) return { type: "batch", id: batchId };
  if (event.type === "lead.received") {
    // A webhook that makes no deal gives a contact.
    if (dealId) return { type: "deal", id: dealId };
    return contactId ? { type: "contact", id: contactId } : null;
  }
  if (event.type.startsWith("deal.")) {
    return dealId ? { type: "deal", id: dealId } : null;
  }
  if (isAboutContact(event.type)) {
    return contactId ? { type: "contact", id: contactId } : null;
  }
  if (event.type === "chats.waiting") {
    const { payload } = event;
    return "deviceId" in payload && payload.deviceId
      ? { type: "device", id: payload.deviceId }
      : null;
  }
  // A chat, or a handoff, which is of a chat or of a deal.
  if (chatId) return { type: "chat", id: chatId };
  return dealId ? { type: "deal", id: dealId } : null;
};

const isIn = (chosen: string[], id: string | null | undefined): boolean =>
  chosen.length === 0 || (!!id && chosen.includes(id));

const present = <T>(values: (T | null)[]): T[] => [
  ...new Set(values.filter((value): value is T => value !== null)),
];

/**
 * Turns the new events of an account into works for its agents: each hears of
 * what it chose, about what is its own, never of what it did itself. What
 * happens to one subject in a short while is one work.
 */
@injectable()
export class AgentGatherer {
  constructor(
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.AccountEventRelayRepository)
    private readonly relays: IAccountEventRelayRepository,
    @inject(DI_TOKENS.AppConfig)
    private readonly config: AppConfig,
  ) {}

  async gather(
    accountId: string,
    all: AccountEventRecord[],
    modules: readonly PlatformFeature[],
    now: Date,
  ): Promise<GatheredWork[]> {
    if (!modules.includes("AI_ACTIONS") || !modules.includes("MCP")) return [];
    const possible = all.filter(isAgentEvent);
    if (possible.length === 0) return [];
    const agents = await this.agents.list(accountId);
    const events = possible.filter((event) =>
      agents.some((agent) => agent.isWokenBy(event.type, event.occurredAt)),
    );
    if (events.length === 0) return [];

    const audience = await this.audienceOf(accountId, events);
    const works = new Map<string, GatheredWork>();
    // The rows of a chat's start, one per deal, are one event.
    const started = new Set<string>();
    for (const event of events) {
      const subject = subjectOf(event);
      if (!subject) continue;
      if (event.type === "chat.started") {
        if (started.has(subject.id)) continue;
        started.add(subject.id);
      }
      for (const agent of agents) {
        if (
          !agent.isWokenBy(event.type, event.occurredAt) ||
          (event.actor?.type === "agent" && event.actor.id === agent.id) ||
          !this.isFor(agent, event, audience)
        ) {
          continue;
        }
        const key = `${agent.id}/${workLine(subject)}`;
        const { dueAt, gatherUntil } = this.whenOf(event, subject, now);
        const work = works.get(key);
        if (!work) {
          works.set(key, {
            agentId: agent.id,
            subject,
            eventIds: [event.id],
            eventTypes: [event.type],
            dueAt,
            gatherUntil,
          });
          continue;
        }
        work.eventIds.push(event.id);
        if (!work.eventTypes.includes(event.type)) {
          work.eventTypes.push(event.type);
        }
        if (dueAt < work.dueAt) {
          work.dueAt = dueAt;
          work.gatherUntil = gatherUntil;
        }
      }
    }
    return [...works.values()];
  }

  private async audienceOf(
    accountId: string,
    events: AgentEvent[],
  ): Promise<Audience> {
    const ids = (
      which: (event: AgentEvent) => boolean,
      id: (event: AgentEvent) => string | null,
    ) => present(events.filter(which).map(id));
    const [holders, askers] = await Promise.all([
      this.relays.holdersOf(
        accountId,
        ids(isOfContact, ({ subject }) => subject.contactId),
      ),
      this.relays.askersOf(
        accountId,
        ids(
          (event) => isHandoff(event) || isOfRefusal(event),
          ({ subject }) => subject.aiActionId,
        ),
      ),
    ]);
    return { holders, askers };
  }

  private isFor(
    agent: Agent,
    event: AgentEvent,
    { holders, askers }: Audience,
  ): boolean {
    const { type, subject, payload } = event;
    const isAgent = (who: { type: string; id: string } | null | undefined) =>
      who?.type === "agent" && who.id === agent.id;
    const isAsker =
      !!subject.aiActionId && askers.get(subject.aiActionId) === agent.id;
    if (isHandoff(event)) return isAsker;
    // Of who scheduled it, even when the chat is with somebody else by now.
    if (isScheduledMessageEvent(type)) {
      return (
        "author" in payload &&
        isAgent(payload.author as { type: string; id: string })
      );
    }
    // The refusal itself tells it, in a work of its own.
    if (
      isAsker &&
      isOfRefusal(event) &&
      agent.isWokenBy("action.decided", event.occurredAt)
    ) {
      return false;
    }
    if (isAgent(subject.assignee)) return true;
    // It is told too that something is no longer its own.
    if (
      "from" in payload &&
      isAgent(payload.from as { type: string; id: string } | null)
    ) {
      return true;
    }
    const ofContact = isOfContact(event)
      ? holders.filter(
          ({ contactId, pipelineId }) =>
            contactId === subject.contactId &&
            (pipelineId !== null || !isMessageEvent(type)),
        )
      : [];
    if (ofContact.some(({ agentId }) => agentId === agent.id)) return true;

    const { unassigned, pipelineIds, deviceIds } = agent.reach;
    if (!unassigned || isOfGroup(event)) return false;
    if (isAboutContact(type)) {
      return ofContact.length === 0
        ? pipelineIds.length === 0 && deviceIds.length === 0
        : ofContact.some(
            ({ isFree, pipelineId, deviceId }) =>
              isFree &&
              (pipelineId
                ? isIn(pipelineIds, pipelineId)
                : isIn(deviceIds, deviceId)),
          );
    }
    if (subject.assignee) return false;
    if (type.startsWith("deal.") || type === "lead.received") {
      return isIn(pipelineIds, subject.pipelineId);
    }
    // Somebody has the deal of who wrote it.
    if (isMessageEvent(type) && ofContact.some(({ isFree }) => !isFree)) {
      return false;
    }
    return isIn(deviceIds, "deviceId" in payload ? payload.deviceId : null);
  }

  private whenOf(
    { type }: AgentEvent,
    subject: WorkSubject,
    now: Date,
  ): Pick<GatheredWork, "dueAt" | "gatherUntil"> {
    const after = (ms: number) => new Date(now.getTime() + ms);
    if (subject.type === "batch") {
      return { dueAt: after(BATCH_QUIET_MS), gatherUntil: null };
    }
    if (AT_ONCE.includes(type)) {
      return { dueAt: after(AT_ONCE_MS), gatherUntil: after(AT_ONCE_MS) };
    }
    return {
      dueAt: after(
        Math.min(
          this.config.AGENT_QUEUE_QUIET_MS,
          this.config.AGENT_QUEUE_MAX_WAIT_MS,
        ),
      ),
      gatherUntil: after(this.config.AGENT_QUEUE_MAX_WAIT_MS),
    };
  }
}
