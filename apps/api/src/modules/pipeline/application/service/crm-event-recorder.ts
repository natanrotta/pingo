import { randomUUID } from "node:crypto";
import { inject, injectable } from "tsyringe";
import type {
  CrmEventSource,
  DealEventPayloads,
  DealEventType,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/ai-actions/domain/value-object/actor";
import { CrmEvent } from "@modules/pipeline/domain/entity/crm-event.entity";
import type { IErrorReporter } from "@shared/provider/error-reporter.interface";
import type { IJobQueue } from "@shared/provider/job-queue.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export const CRM_EVENT_QUEUE = "crm-event";

/** Something that happened to a deal, complete: its time, its author and the
 *  names of the moment. The recorder gives it its id. */
export type NewCrmEvent = {
  [Type in DealEventType]: {
    accountId: string;
    dealId: string;
    contactId: string;
    type: Type;
    origin: ChangeOrigin;
    payload: DealEventPayloads[Type];
    /** The agent's action it came from. */
    aiActionId?: string | null;
    /** Default: now. */
    occurredAt?: Date;
  };
}[DealEventType];

/** A `crm-event` job: the row to insert, as JSON. */
export interface CrmEventJob {
  id: string;
  accountId: string;
  dealId: string;
  contactId: string;
  type: DealEventType;
  actorUserId: string | null;
  actorAgentId: string | null;
  source: CrmEventSource;
  aiActionId: string | null;
  payload: DealEventPayloads[DealEventType];
  occurredAt: string;
  /** Turns that failed in a row. */
  failures?: number;
}

export const crmEventOfJob = (job: CrmEventJob): CrmEvent =>
  new CrmEvent({
    id: job.id,
    accountId: job.accountId,
    dealId: job.dealId,
    contactId: job.contactId,
    type: job.type,
    origin: {
      actor: job.actorAgentId
        ? { type: "agent", agentId: job.actorAgentId }
        : job.actorUserId
          ? { type: "user", userId: job.actorUserId }
          : null,
      source: job.source,
    },
    aiActionId: job.aiActionId,
    payload: job.payload,
    occurredAt: new Date(job.occurredAt),
  });

export interface DealTransaction {
  atomic<T>(run: () => Promise<T>): Promise<T>;
  readonly active: boolean;
  append(events: CrmEventJob[]): Promise<void>;
}
// Deal mutations write the history in the same transaction. Separate notifications
// (e.g. agent activity) still go through the background worker.
@injectable()
export class CrmEventRecorder {
  constructor(
    @inject(DI_TOKENS.JobQueue) private readonly queue: IJobQueue,
    @inject(DI_TOKENS.LoggerProvider) private readonly logger: ILoggerProvider,
    @inject(DI_TOKENS.ErrorReporter) private readonly reporter: IErrorReporter,
    @inject(DI_TOKENS.DealTransaction) private readonly unit?: DealTransaction,
  ) {}
  atomic<T>(run: () => Promise<T>): Promise<T> {
    return this.unit ? this.unit.atomic(run) : run();
  }

  async record(events: NewCrmEvent | NewCrmEvent[]): Promise<void> {
    const now = new Date();
    const jobs = [events].flat().map((event) => this.job(event, now));
    if (this.unit?.active) return this.unit.append(jobs);
    await Promise.all(jobs.map((job) => this.enqueue(job)));
  }

  private job(event: NewCrmEvent, now: Date): CrmEventJob {
    const { actor, source } = event.origin;
    const job: CrmEventJob = {
      id: randomUUID(),
      accountId: event.accountId,
      dealId: event.dealId,
      contactId: event.contactId,
      type: event.type,
      actorUserId: actor?.type === "user" ? actor.userId : null,
      actorAgentId: actor?.type === "agent" ? actor.agentId : null,
      source,
      aiActionId: event.aiActionId ?? event.origin.aiActionId ?? null,
      payload: event.payload,
      occurredAt: (event.occurredAt ?? now).toISOString(),
    };
    return job;
  }
  private async enqueue(job: CrmEventJob) {
    try {
      await this.queue.enqueue(CRM_EVENT_QUEUE, job, { key: job.id });
    } catch (error) {
      const context = {
        job: CRM_EVENT_QUEUE,
        accountId: job.accountId,
        dealId: job.dealId,
        type: job.type,
      };
      this.logger.error(
        { ...context, error: error instanceof Error ? error.name : "unknown" },
        "an event of a deal's history was not recorded",
      );
      this.reporter.report(error, context);
    }
  }
}
