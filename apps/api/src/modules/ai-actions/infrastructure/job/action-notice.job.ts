import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { runOrAskAgain, type JobWorkers } from "@core/provider/queue";
import {
  ACTION_NOTICE_QUEUE,
  type ActionNoticeJob,
} from "@modules/ai-actions/application/service/action-notice.service";
import {
  HandleNoticeRepliesUseCase,
  SendActionNoticeUseCase,
} from "@modules/ai-actions/application/use-case/notices";
import type { IDevicesRepository } from "@modules/devices/domain/repository/devices-repository.interface";
import type { IJobQueue } from "@shared/provider/job-queue.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export const NOTICE_REPLIES_QUEUE = "ai-notice-replies";
export const ACTION_NOTICE_CONCURRENCY = 4;
export const NOTICE_REPLIES_CONCURRENCY = 2;

/** An `ai-notice-replies` job: read what arrived at this notifier. */
export interface NoticeRepliesJob {
  accountId: string;
  deviceId: string;
}

/** How the job hears that a device has new events: `IDeviceEventsListener`'s
 *  `subscribe`, handed in by who starts the jobs, since the events depend on
 *  modules that depend on Ações da IA. */
export type SubscribeToDeviceEvents = (
  listener: (deviceId: string) => void,
  onListening?: () => void,
) => () => void;

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : "unknown";

export interface ActionNoticeJobDeps {
  send: Pick<SendActionNoticeUseCase, "execute">;
  queue: IJobQueue;
  logger: Pick<ILoggerProvider, "error">;
}

/**
 * The `ai-action-notice` job: the WhatsApp notice of one action. What becomes
 * of the notice (sent, not sent, not wanted) is the use case's to settle and
 * to write in the action's history; only an error nobody expected (the
 * database, say) is asked for again.
 */
export async function runActionNotice(
  job: ActionNoticeJob,
  { send, queue, logger }: ActionNoticeJobDeps,
): Promise<void> {
  await runOrAskAgain(
    async () => {
      await send.execute(job);
    },
    (runAt) =>
      queue.enqueue(ACTION_NOTICE_QUEUE, job, {
        key: `${job.actionId}:${job.type}`,
        runAt,
      }),
    (error) =>
      logger.error(
        {
          job: ACTION_NOTICE_QUEUE,
          actionId: job.actionId,
          error: errorName(error),
        },
        "ai action notice failed",
      ),
  );
}

export interface NoticeRepliesJobDeps {
  handle: Pick<HandleNoticeRepliesUseCase, "execute">;
  devices: Pick<IDevicesRepository, "findNotifier">;
  queue: IJobQueue;
  logger: Pick<ILoggerProvider, "error">;
}

const askReplies = (queue: IJobQueue, job: NoticeRepliesJob, runAt?: Date) =>
  queue.enqueue(NOTICE_REPLIES_QUEUE, job, {
    key: job.deviceId,
    ...(runAt && { runAt }),
  });

/**
 * The `ai-notice-replies` job: one page of what arrived at a notifier. The
 * device is read again by its account: a notifier that was removed meanwhile
 * is read no more. More than a page goes on in the next job.
 */
export async function runNoticeReplies(
  job: NoticeRepliesJob,
  { handle, devices, queue, logger }: NoticeRepliesJobDeps,
): Promise<void> {
  await runOrAskAgain(
    async () => {
      const notifier = await devices.findNotifier(job.accountId);
      if (notifier?.id !== job.deviceId) return;
      if (await handle.execute(job)) await askReplies(queue, job);
    },
    (runAt) => askReplies(queue, job, runAt),
    (error) =>
      logger.error(
        {
          job: NOTICE_REPLIES_QUEUE,
          deviceId: job.deviceId,
          error: errorName(error),
        },
        "notice replies were not read",
      ),
  );
}

/** Which account a device is the notifier of. Whether a device is a notifier
 *  never changes, so the answer is kept: most events are of ordinary devices,
 *  and each would cost a query. */
export class NotifierLookup {
  private readonly known = new Map<string, string | null>();

  constructor(
    private readonly devices: Pick<
      IDevicesRepository,
      "findNotifierAccountInternal"
    >,
    private readonly max = 5000,
  ) {}

  async accountOf(deviceId: string): Promise<string | null> {
    const known = this.known.get(deviceId);
    if (known !== undefined) return known;
    const accountId = await this.devices.findNotifierAccountInternal(deviceId);
    if (this.known.size >= this.max) this.known.clear();
    this.known.set(deviceId, accountId);
    return accountId;
  }
}

export async function startActionNoticeJobs(
  workers: JobWorkers,
  logger: Pick<ILoggerProvider, "error">,
  subscribe: SubscribeToDeviceEvents,
): Promise<() => void> {
  const queue = container.resolve<IJobQueue>(DI_TOKENS.JobQueue);
  const devices = container.resolve<IDevicesRepository>(
    DI_TOKENS.DevicesRepository,
  );
  const noticeDeps: ActionNoticeJobDeps = {
    send: container.resolve(SendActionNoticeUseCase),
    queue,
    logger,
  };
  const repliesDeps: NoticeRepliesJobDeps = {
    handle: container.resolve(HandleNoticeRepliesUseCase),
    devices,
    queue,
    logger,
  };
  await workers.work<ActionNoticeJob>(
    ACTION_NOTICE_QUEUE,
    { concurrency: ACTION_NOTICE_CONCURRENCY },
    (job) => runActionNotice(job, noticeDeps),
  );
  await workers.work<NoticeRepliesJob>(
    NOTICE_REPLIES_QUEUE,
    { concurrency: NOTICE_REPLIES_CONCURRENCY },
    (job) => runNoticeReplies(job, repliesDeps),
  );

  const lookup = new NotifierLookup(devices);
  const failed = (deviceId: string | null) => (error: unknown) =>
    logger.error(
      { job: NOTICE_REPLIES_QUEUE, deviceId, error: errorName(error) },
      "notice replies were not asked for",
    );
  const onEvent = (deviceId: string): void =>
    void lookup
      .accountOf(deviceId)
      .then((accountId) =>
        accountId ? askReplies(queue, { accountId, deviceId }) : undefined,
      )
      .catch(failed(deviceId));
  // What arrived while no process listened (a restart, a lost connection).
  const catchUp = (): void =>
    void devices
      .listNotifiersInternal()
      .then((notifiers) =>
        Promise.all(notifiers.map((job) => askReplies(queue, job))),
      )
      .catch(failed(null));
  const unsubscribe = subscribe(onEvent, catchUp);
  catchUp();
  return unsubscribe;
}
