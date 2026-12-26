import { startInboxJobs } from "./event-inbox-jobs";
import { startBulkJobs } from "@modules/bulk/infrastructure/bulk-worker";
import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { logger } from "@core/http/logger";
import { PgBossJobQueue } from "@core/provider/queue";
import { startContactImportJobs } from "@modules/contacts/infrastructure/job/contact-imports.job";
import { startMediaJobs } from "@modules/conversations/infrastructure/job/media.job";
import { startScheduledMessageJobs } from "@modules/conversations/infrastructure/job/scheduled-messages.job";
import { startCustomFieldErasureJobs } from "@modules/custom-fields/infrastructure/job/custom-field-erasure.job";
import { startCustomFieldRolloutJobs } from "@modules/custom-fields/infrastructure/job/custom-field-rollout.job";
import type { HistorySyncTracker } from "@modules/devices/application/service/history-sync-tracker.service";
import { startDeviceProfileJobs } from "@modules/devices/infrastructure/job/device-profile.job";
import { startEmailSendJobs } from "@modules/email-marketing/infrastructure/job/email-sends.job";
import { startActionNoticeJobs } from "@modules/ai-actions/infrastructure/job/action-notice.job";
import { startActionWebhookJobs } from "@modules/ai-actions/infrastructure/job/action-webhook.job";
import { startAgentWorkJobs } from "@modules/ai-actions/infrastructure/job/agent-works.job";
import { startAiActionJobs } from "@modules/ai-actions/infrastructure/job/ai-actions.job";
import type { IDeviceEventsListener } from "@modules/events/domain/provider/device-events-listener.interface";
import { startStalledDealJobs } from "@modules/pipeline/infrastructure/job/stalled-deals.job";
import { startReplyJobs } from "@modules/replies/infrastructure/job/replies.job";
import { startAccountEventJobs } from "@modules/webhooks/infrastructure/job/account-events.job";
import { startWebhookJobs } from "@modules/webhooks/infrastructure/job/webhook.job";
import { ErrorCodes } from "@shared/error/error-codes";
import { startDaily } from "./daily";

/**
 * Starts the background work of this process and returns how to stop it, which
 * waits for what is running. The work is jobs on a queue in Postgres
 * (pg-boss): each is asked for by what changes it (a campaign started, a new
 * event of a device, a person's request) or by its time (a schedule, a retry),
 * and runs once in whichever process takes it, so it is safe with several
 * processes and a restart loses nothing. Periodic sweeps cover deferred events, webhooks, the
 * waiting chats, what is left of the accounts' events and what time changes in
 * the actions and in the queues of the agents (every minute), the stalled deals
 * (every hour), and the daily tasks. A queue that
 * does not start is fatal: the process exits, to be started again.
 */
export function startBackgroundJobs(): () => Promise<void> {
  const queue = container.resolve(PgBossJobQueue);
  const stopDaily = startDaily(logger);
  const stopListening: Array<() => void> = [];
  const started = (async () => {
    await startEmailSendJobs(queue, logger);
    await startInboxJobs(queue);
    stopListening.push(await startWebhookJobs(queue, logger));
    stopListening.push(await startAccountEventJobs(queue, logger));
    stopListening.push(await startMediaJobs(queue, logger));
    await startScheduledMessageJobs(queue, logger);
    await startDeviceProfileJobs(queue, logger);
    await startReplyJobs(queue);
    await startBulkJobs(queue, logger);
    await startStalledDealJobs(queue);
    await startContactImportJobs(queue, logger);
    await startCustomFieldRolloutJobs(queue, logger);
    await startCustomFieldErasureJobs(queue, logger);
    await startAiActionJobs(queue, logger);
    await startActionWebhookJobs(queue, logger);
    await startAgentWorkJobs(queue, logger);
    // Ações da IA cannot know the events' listener (it would close a cycle):
    // it is handed how to subscribe.
    const events = container.resolve<IDeviceEventsListener>(
      DI_TOKENS.DeviceEventsListener,
    );
    stopListening.push(
      await startActionNoticeJobs(queue, logger, (listener, onListening) =>
        events.subscribe(listener, onListening),
      ),
    );
  })();
  // Unhandled on purpose: the graceful shutdown takes it as fatal.
  void started.then(() => undefined);
  return async () => {
    // A "sync now" takes minutes: it stops before its next chat.
    container
      .resolve<HistorySyncTracker>(DI_TOKENS.HistorySyncTracker)
      .stopAll(ErrorCodes.HISTORY_SYNC_UNAVAILABLE, new Date());
    await started.catch(() => undefined);
    for (const stop of stopListening) stop();
    await stopDaily();
    await queue.stop();
  };
}
