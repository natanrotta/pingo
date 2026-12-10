import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { runOrAskAgain, type JobWorkers } from "@core/provider/queue";
import {
  CRM_EVENT_QUEUE,
  type CrmEventJob,
  crmEventOfJob,
} from "@modules/pipeline/application/service/crm-event-recorder";
import type { ICrmEventsRepository } from "@modules/pipeline/domain/repository/crm-events-repository.interface";
import { isTransientError } from "@shared/error";
import type { IErrorReporter } from "@shared/provider/error-reporter.interface";
import type { IJobQueue } from "@shared/provider/job-queue.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** Events inserted at once in each process. */
export const CRM_EVENT_CONCURRENCY = 4;

/** Turns of an event that may fail in a row before it is given up. */
export const CRM_EVENT_MAX_FAILURES = 5;

export interface CrmEventJobDeps {
  events: ICrmEventsRepository;
  queue: IJobQueue;
  logger: Pick<ILoggerProvider, "error">;
  reporter: IErrorReporter;
}

/**
 * The `crm-event` job: inserts one event of a deal's history, as it was
 * recorded (nothing is read again). Its id is the row's, so a job that runs
 * twice inserts once. A failure that may pass (the database is away) asks for
 * the job again a minute later, up to `CRM_EVENT_MAX_FAILURES` in a row; one
 * that will not pass, or the last of those, is reported and the event is lost.
 */
export async function runCrmEvent(
  job: CrmEventJob,
  { events, queue, logger, reporter }: CrmEventJobDeps,
): Promise<void> {
  const failures = job.failures ?? 0;
  let failure: unknown;
  await runOrAskAgain(
    () => events.insert(crmEventOfJob(job)),
    async (runAt) => {
      if (
        !isTransientError(failure) ||
        failures + 1 >= CRM_EVENT_MAX_FAILURES
      ) {
        reporter.report(failure, {
          job: CRM_EVENT_QUEUE,
          eventId: job.id,
          accountId: job.accountId,
          dealId: job.dealId,
          type: job.type,
        });
        return;
      }
      await queue.enqueue(
        CRM_EVENT_QUEUE,
        { ...job, failures: failures + 1 },
        { key: job.id, runAt },
      );
    },
    (error) => {
      failure = error;
      logger.error(
        {
          job: CRM_EVENT_QUEUE,
          eventId: job.id,
          failures: failures + 1,
          error: error instanceof Error ? error.name : "unknown",
        },
        "an event of a deal's history was not inserted",
      );
    },
  );
}

export async function startCrmEventJobs(
  workers: JobWorkers,
  logger: Pick<ILoggerProvider, "error">,
): Promise<void> {
  const deps: CrmEventJobDeps = {
    events: container.resolve<ICrmEventsRepository>(
      DI_TOKENS.CrmEventsRepository,
    ),
    queue: container.resolve<IJobQueue>(DI_TOKENS.JobQueue),
    reporter: container.resolve<IErrorReporter>(DI_TOKENS.ErrorReporter),
    logger,
  };
  await workers.work<CrmEventJob>(
    CRM_EVENT_QUEUE,
    { concurrency: CRM_EVENT_CONCURRENCY },
    (job) => runCrmEvent(job, deps),
  );
}
