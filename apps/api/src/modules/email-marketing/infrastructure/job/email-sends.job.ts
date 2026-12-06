import { container } from "tsyringe";
import {
  PromoteScheduledEmailCampaignsUseCase,
  RunEmailSendsUseCase,
} from "@modules/email-marketing/application/use-case/sends";

/** A round a minute: the quota is per day, and a round sends 50 e-mails of
 *  an account at most. */
export const EMAIL_SENDS_INTERVAL_MS = 60_000;
/** A scheduled campaign starts at most this late. */
export const EMAIL_SCHEDULE_PROMOTE_INTERVAL_MS = 30_000;

/**
 * The `email-sends` loop: sends what the day's quota of each account leaves.
 * Its state is only rows (campaign and recipient statuses, the lease on the
 * connection), so a restart continues where it stopped, and an account is
 * sent by one process at a time.
 */
export async function runEmailSends(): Promise<void> {
  await container.resolve(RunEmailSendsUseCase).execute();
}

/** The `email-schedule-promote` loop: scheduled campaigns whose time came
 *  start sending, apart from the send rounds. */
export async function runEmailSchedulePromote(): Promise<void> {
  await container.resolve(PromoteScheduledEmailCampaignsUseCase).execute();
}
