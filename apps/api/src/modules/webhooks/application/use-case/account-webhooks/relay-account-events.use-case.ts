import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { inject, injectable } from "tsyringe";
import {
  ACCOUNT_EVENT_TYPES,
  type AccountEventType,
  type BatchCompletedMessage,
  DEVICE_TYPES,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAccountEventFeedRepository } from "@modules/activity/domain/repository/account-event-feed-repository.interface";
import { toEventMessage } from "@modules/activity/domain/value-object/event-message";
import { eventPayload } from "@modules/activity/domain/value-object/event-contract";
import { EventReader } from "@modules/activity/domain/value-object/event-reader";
import type { IAgentQueueJobs } from "@modules/ai-actions/domain/provider/agent-queue-jobs.interface";
import { AgentGatherer } from "@modules/webhooks/application/service/agent-gatherer";
import type { AccountWebhook } from "@modules/webhooks/domain/entity/account-webhook.entity";
import {
  BATCH_QUIET_MS,
  batchOf,
} from "@modules/webhooks/domain/value-object/event-batch";
import type { IEventDeliveryQueue } from "@modules/webhooks/domain/provider/event-delivery-queue.interface";
import type {
  AccountEventBatch,
  GatheredWork,
  IAccountEventRelayRepository,
  NewAccountDelivery,
} from "@modules/webhooks/domain/repository/account-event-relay-repository.interface";
import type { IAccountWebhooksRepository } from "@modules/webhooks/domain/repository/account-webhooks-repository.interface";

const MAX_EVENTS = 200;
/** Then the account goes to the end of the line. */
const MAX_ROUNDS = 10;

/**
 * Gives the new events of an account their position (`seq`) and turns them
 * into the deliveries of its webhooks and the works of its agents. All of it is
 * saved together, from the position that was read, so a crash neither loses nor
 * repeats an event and two processes on one account cannot both win. The position is given here,
 * after the commit of who wrote the event, so a reader by cursor never misses
 * one that was committed late.
 */
@injectable()
export class RelayAccountEventsUseCase {
  constructor(
    @inject(DI_TOKENS.AccountEventFeedRepository)
    private readonly events: IAccountEventFeedRepository,
    @inject(DI_TOKENS.AccountEventRelayRepository)
    private readonly relays: IAccountEventRelayRepository,
    @inject(DI_TOKENS.AccountWebhooksRepository)
    private readonly webhooks: IAccountWebhooksRepository,
    @inject(DI_TOKENS.EventDeliveryQueue)
    private readonly queue: IEventDeliveryQueue,
    @inject(AgentGatherer)
    private readonly gatherer: AgentGatherer,
    @inject(DI_TOKENS.AgentQueueJobs)
    private readonly agents: IAgentQueueJobs,
    @inject(DI_TOKENS.LoggerProvider) private readonly logger?: ILoggerProvider,
  ) {}

  /** When the account has to be looked at again; null when there is no more. */
  async execute(accountId: string): Promise<Date | null> {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const next = await this.relay(accountId);
      if (next !== "more") return next;
    }
    return new Date();
  }

  private async relay(accountId: string): Promise<Date | null | "more"> {
    const fromSeq = await this.events.lastSeq(accountId);
    const events = await this.events.listUnnumbered(accountId, MAX_EVENTS);
    const batches = new Map(
      (
        await this.relays.listBatches(
          accountId,
          events.flatMap((e) => batchOf(e) ?? []),
        )
      ).map((batch) => [batch.batchId, batch]),
    );
    if (events.length === 0 && batches.size === 0) return null;

    const [listening, modules] = await Promise.all([
      this.webhooks.listListening(accountId),
      this.relays.activeModules(accountId),
    ]);
    // An event of a module that is off is numbered, and told to nobody.
    const shown = new EventReader(modules);
    const now = new Date();
    const deliveries: NewAccountDelivery[] = [];
    const grown = new Set<string>();
    const eligible: typeof events = [];
    const dispositions = events.map((event, index) => {
      const payload = eventPayload(event.type, event.payload);
      if (
        !payload ||
        ("chatId" in payload &&
          event.subject.chatId &&
          event.subject.chatId !== payload.chatId) ||
        ("pipelineId" in payload &&
          event.subject.pipelineId &&
          event.subject.pipelineId !== payload["pipelineId"])
      )
        return "quarantined";
      if (event.duplicateStart) return "duplicate";
      if (!shown.reads({ ...event, payload })) return "filtered";
      eligible.push({ ...event, payload });
      const seq = fromSeq + index + 1;

      const batchId = batchOf(event);
      if (batchId) {
        // Nobody to tell: the batch is not followed.
        if (listening.length === 0) return "unmatched";
        grown.add(batchId);
        batches.set(batchId, {
          batchId,
          fromSeq: batches.get(batchId)?.fromSeq ?? seq,
          lastSeq: seq,
          dueAt: new Date(now.getTime() + BATCH_QUIET_MS),
        });
        return "batch";
      }
      const previous = deliveries.length;
      const message = toEventMessage({ ...event, payload }, seq);
      for (const webhook of listening) {
        if (
          webhook.listenedAt(event.occurredAt) &&
          webhook.chose(event.type, event.subject.pipelineId)
        ) {
          deliveries.push({
            webhookId: webhook.id,
            event: { ...message },
            eventType: event.type,
            seq,
          });
        }
      }
      return previous === deliveries.length ? "unmatched" : "routed";
    });

    // A full unrelated page must not starve a quiet batch. Never close a
    // batch touched here while a sibling might still wait past this page.
    const more = events.length === MAX_EVENTS;
    const touched = new Set(events.map(batchOf));
    const over = [...batches.values()]
      .filter(
        ({ dueAt, batchId }) =>
          (!more || !touched.has(batchId)) &&
          (listening.length === 0 || dueAt <= now),
      )
      .slice(0, 10);
    for (const batch of over) {
      deliveries.push(
        ...(await this.tell(accountId, batch, listening, shown, now)),
      );
      batches.delete(batch.batchId);
    }

    const works = await this.gatherer.gather(accountId, eligible, modules, now);
    const gathered = new Set(works.flatMap((w) => w.eventIds));
    const moved = await this.relays.fanOut({
      dispositions: dispositions.map((state, i) =>
        state === "unmatched" && gathered.has(events[i]!.id) ? "routed" : state,
      ),
      accountId,
      fromSeq,
      eventIds: events.map(({ id }) => id),
      deliveries,
      works,
      open: [...grown].flatMap((id) => batches.get(id) ?? []),
      closed: over.map(({ batchId }) => batchId),
    });
    // Another process has the account: it goes on from there.
    if (!moved) return null;
    const quarantined = dispositions.filter(
      (value) => value === "quarantined",
    ).length;
    const metrics = {
      accountId,
      fromSeq,
      toSeq: fromSeq + events.length,
      read: events.length,
      deliveries: deliveries.length,
      works: works.length,
      quarantined,
    };
    if (quarantined) this.logger?.warn(metrics, "account events quarantined");
    else this.logger?.info(metrics, "account events relayed");
    for (const webhookId of new Set(deliveries.map((d) => d.webhookId))) {
      await this.queue.deliver({ accountId, webhookId });
    }
    await this.wake(accountId, works);
    if (more) return "more";
    const dueAt = [...batches.values()].map((batch) => batch.dueAt.getTime());
    return dueAt.length > 0 ? new Date(Math.min(...dueAt)) : null;
  }

  /** Each agent's queue is looked at when the first of its works is due. */
  private async wake(accountId: string, works: GatheredWork[]): Promise<void> {
    const dueAt = new Map<string, Date>();
    for (const work of works) {
      const first = dueAt.get(work.agentId);
      if (!first || work.dueAt < first) dueAt.set(work.agentId, work.dueAt);
    }
    for (const [agentId, at] of dueAt) {
      await this.agents.dispatch({ accountId, agentId }, at);
    }
  }

  /** One delivery for each webhook that hears something of the batch, with
   *  what happened since it listens. */
  private async tell(
    accountId: string,
    batch: AccountEventBatch,
    listening: AccountWebhook[],
    shown: EventReader,
    now: Date,
  ): Promise<NewAccountDelivery[]> {
    if (listening.length === 0) return [];
    const { batchId, fromSeq, lastSeq } = batch;
    const [first] = await this.events.list(accountId, {
      after: fromSeq - 1,
      batchId,
      types: ACCOUNT_EVENT_TYPES,
      channels: DEVICE_TYPES,
      limit: 1,
    });
    if (!first) return [];
    const deliveries: NewAccountDelivery[] = [];
    for (const webhook of listening) {
      const counts: Partial<Record<AccountEventType, number>> = {};
      for (const { type, pipelineId, count } of await this.relays.countBatch(
        accountId,
        batch,
        {
          since: webhook.listensSince,
          types: shown.types,
          channels: shown.channels,
        },
      )) {
        if (webhook.chose(type, pipelineId)) {
          counts[type] = (counts[type] ?? 0) + count;
        }
      }
      if (Object.keys(counts).length === 0) continue;
      const event: BatchCompletedMessage = {
        eventId: `${batchId}:${lastSeq}`,
        type: "batch.completed",
        seq: lastSeq,
        timestamp: now.toISOString(),
        actor: first.actor,
        source: first.source,
        data: { batchId, counts },
      };
      deliveries.push({
        webhookId: webhook.id,
        event: { ...event },
        eventType: event.type,
        seq: lastSeq,
      });
    }
    return deliveries;
  }
}
