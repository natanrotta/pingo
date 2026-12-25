import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { runOrAskAgain, type JobWorkers } from "@core/provider/queue";
import {
  SendAccountEmailsUseCase,
  StartScheduledEmailCampaignUseCase,
} from "@modules/email-marketing/application/use-case/sends";
import type { IEmailSendQueue } from "@modules/email-marketing/domain/provider/email-send-queue.interface";
import type { IEmailSendsRepository } from "@modules/email-marketing/domain/repository/email-sends-repository.interface";
import type { IEmailWebhookEventsRepository } from "@modules/email-marketing/domain/repository/email-webhook-events-repository.interface";
import {
  EMAIL_CAMPAIGN_START_QUEUE,
  EMAIL_CLICK_QUEUE,
  EMAIL_SEND_QUEUE,
  type EmailCampaignStartJob,
  type EmailClickJob,
  type EmailSendJob,
} from "@modules/email-marketing/infrastructure/provider/job-email-send-queue.provider";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** Accounts sending at once in each process. */
const SEND_CONCURRENCY = 4;

/**
 * The jobs of the campaigns. `email-send` sends a turn of an account and asks
 * for the next one (now, at the end of a pause, or never); `email-campaign-
 * start` starts a scheduled campaign at its time; `email-click` tells of a
 * click once a machine's would have been taken back, asking again like a turn. Nothing looks at the tables
 * on a clock: the jobs are asked for by what changes them. When the process
 * starts, what was left SENDING or SCHEDULED is asked for once (a job already
 * waiting stays as it is). A turn that fails asks for the account again a
 * minute later, so its campaigns never stop on their own.
 */
export async function startEmailSendJobs(
  workers: JobWorkers,
  logger: Pick<ILoggerProvider, "error">,
): Promise<void> {
  const queue = container.resolve<IEmailSendQueue>(DI_TOKENS.EmailSendQueue);
  await workers.work<EmailSendJob>(
    EMAIL_SEND_QUEUE,
    { concurrency: SEND_CONCURRENCY },
    ({ accountId }) =>
      runOrAskAgain(
        async () => {
          const next = await container
            .resolve(SendAccountEmailsUseCase)
            .execute(accountId);
          if (next) await queue.sendFor(accountId, next);
        },
        (runAt) => queue.sendFor(accountId, runAt),
        (error) =>
          logger.error(
            {
              job: EMAIL_SEND_QUEUE,
              accountId,
              error: error instanceof Error ? error.name : "unknown",
            },
            "a turn of sends failed",
          ),
      ),
  );
  await workers.work<EmailCampaignStartJob>(
    EMAIL_CAMPAIGN_START_QUEUE,
    { concurrency: 1 },
    async ({ campaignId }) => {
      await container
        .resolve(StartScheduledEmailCampaignUseCase)
        .execute(campaignId);
    },
  );
  await workers.work<EmailClickJob>(
    EMAIL_CLICK_QUEUE,
    { concurrency: SEND_CONCURRENCY },
    ({ accountId, emailId, at }) => {
      const click = { accountId, emailId, at: new Date(at) };
      return runOrAskAgain(
        () =>
          container
            .resolve<IEmailWebhookEventsRepository>(
              DI_TOKENS.EmailWebhookEventsRepository,
            )
            .tellClickInternal(accountId, emailId, click.at),
        (runAt) => queue.tellClickAt(click, runAt),
        (error) =>
          logger.error(
            {
              job: EMAIL_CLICK_QUEUE,
              accountId,
              error: error instanceof Error ? error.name : "unknown",
            },
            "telling of a click failed",
          ),
      );
    },
  );
  const pending = await container
    .resolve<IEmailSendsRepository>(DI_TOKENS.EmailSendsRepository)
    .pendingInternal();
  for (const accountId of pending.accountIds) await queue.sendFor(accountId);
  for (const { campaignId, scheduledAt } of pending.scheduled) {
    await queue.startAt(campaignId, scheduledAt);
  }
}
