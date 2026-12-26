import { enqueueFields } from "../../operation-context";
import { observeJob } from "./job-observation";
import type { PgBoss } from "pg-boss" with { "resolution-mode": "import" };
import { inject, injectable } from "tsyringe";
import { env } from "@core/config";
import { DI_TOKENS } from "@core/container/tokens";
import type {
  EnqueueOptions,
  IJobQueue,
  ILoggerProvider,
} from "@shared/provider";

/** pg-boss keeps its tables here, apart from Prisma's. */
const SCHEMA = "pgboss";
/** Its own small pool: the database's connections are shared. */
const POOL_MAX = 4;
/** A job its process lost (a crash, a deploy) runs again, up to this. */
const RETRY_LIMIT = 3;
const RETRY_DELAY_SECONDS = 30;
/** A new job wakes the workers at once; this only finds the ones whose
 *  time came (`runAt`). */
const DUE_POLL_SECONDS = 5;
/** A job its process lost (a deploy, a crash) frees its key after this,
 *  not pg-boss's 15 min: no job of ours runs this long (the longest, a
 *  media batch, is bounded well under it). */
const EXPIRE_SECONDS = 300;
/** A finished job is kept a day: enough to look into, not to pile up. */
const DELETE_AFTER_SECONDS = 86_400;

export interface WorkOptions {
  /** Jobs of the queue run at once in this process. */
  concurrency: number;
}

export type JobHandler<T> = (data: T) => Promise<void>;

/** What the jobs of a module need to run: their workers, and a clock. */
export type JobWorkers = Pick<PgBossJobQueue, "work" | "schedule">;

/**
 * The queue of the jobs, over pg-boss. Every queue is `stately`: per key, one
 * job waits and one runs. It starts with the first use, so a process that
 * never enqueues opens nothing.
 */
@injectable()
export class PgBossJobQueue implements IJobQueue {
  private boss: PgBoss | null = null;
  private starting: Promise<PgBoss> | null = null;
  private readonly queues = new Map<string, Promise<void>>();
  /** Stopped for good (the shutdown): a late enqueue does not start it again. */
  private stopped = false;

  constructor(
    @inject(DI_TOKENS.LoggerProvider) private readonly logger: ILoggerProvider,
  ) {}

  async enqueue(
    queue: string,
    data: object,
    { key, runAt }: EnqueueOptions,
  ): Promise<void> {
    if (this.stopped) {
      this.logger.warn({ service: "queue", queue }, "enqueue after stop");
      return;
    }
    const boss = await this.queue(queue);
    const startAfter = runAt ?? new Date();
    const group =
      "accountId" in data &&
      typeof data.accountId === "string" &&
      data.accountId
        ? { id: data.accountId }
        : undefined;
    const id = await boss.send(queue, data, {
      ...(group && { group }),
      singletonKey: key,
      startAfter,
      retryLimit: RETRY_LIMIT,
      retryDelay: RETRY_DELAY_SECONDS,
      retryBackoff: true,
      retryDelayMax: 300,
    });
    // With no time, the one waiting stays as it is, even when it is due later:
    // who needs it sooner says so (`runAt`).
    if (id) this.logger.info(enqueueFields(queue, id), "job enqueued");
    if (id || !runAt) return;
    // One already waits for this key: it runs at the earlier of the two.
    const [waiting] = await boss.findJobs<object>(queue, {
      key,
      queued: true,
      limit: 1,
    });
    if (waiting && "startAfter" in waiting) {
      const current = new Date(waiting.startAfter as Date);
      if (startAfter < current) {
        await boss.update(queue, undefined, { id: waiting.id, startAfter });
      }
    }
  }

  /** Runs the jobs of `queue` in this process until `stop`. */
  async work<T extends object>(
    queue: string,
    { concurrency }: WorkOptions,
    handler: JobHandler<T>,
  ): Promise<void> {
    const boss = await this.queue(queue);
    const options = {
      // Keep capacity available to another tenant even when one backlog is large.
      ...(concurrency > 1 && { groupConcurrency: Math.ceil(concurrency / 2) }),
      batchSize: 1,
      includeMetadata: true,
      notifyPollingIntervalSeconds: DUE_POLL_SECONDS,
    } as const;
    // A single-item batch normally sleeps for the polling interval even if
    // more work is ready. Wake only the worker that just settled a job.
    let active = 0;
    for (let n = 0; n < concurrency; n++) {
      const workerId: string = await boss.work<T, void, typeof options>(
        queue,
        options,
        async ([job]) => {
          if (!job) return;
          active++;
          try {
            await observeJob(queue, job, this.logger, () => handler(job.data), {
              activeAtStart: active,
              capacity: concurrency,
            });
          } finally {
            active--;
            if (!this.stopped) boss.notifyWorker(workerId);
          }
        },
      );
    }
  }

  /** A job on a clock (cron, UTC): one run per beat, whatever the processes. */
  async schedule(queue: string, cron: string): Promise<void> {
    const boss = await this.queue(queue);
    await boss.schedule(queue, cron, {}, { singletonKey: queue });
  }

  /** Stops taking jobs and waits for the ones running. */
  async stop(): Promise<void> {
    this.stopped = true;
    const starting = this.starting;
    if (!starting) return;
    const boss = await starting.catch(() => null);
    await boss?.stop({ graceful: true, close: true });
    this.boss = null;
    this.starting = null;
    this.queues.clear();
  }

  private async queue(name: string): Promise<PgBoss> {
    const boss = await this.start();
    let created = this.queues.get(name);
    if (!created) {
      const options = {
        expireInSeconds: EXPIRE_SECONDS,
        deleteAfterSeconds: DELETE_AFTER_SECONDS,
      };
      // create_queue keeps a queue that exists as it was: the update brings
      // one made before these options to them.
      created = boss
        .createQueue(name, { policy: "stately", notify: true, ...options })
        .then(() => boss.updateQueue(name, options));
      this.queues.set(name, created);
      created.catch(() => this.queues.delete(name));
    }
    await created;
    return boss;
  }

  private start(): Promise<PgBoss> {
    if (this.boss) return Promise.resolve(this.boss);
    this.starting ??= (async () => {
      // An ES module: loaded, not required.
      const { PgBoss: Boss } = await import("pg-boss");
      const boss = new Boss({
        connectionString: env.DATABASE_URL,
        schema: SCHEMA,
        max: POOL_MAX,
        useListenNotify: true,
        persistQueueStats: true,
        queueStatRetentionDays: 7,
      });
      boss.on("error", (error: Error) =>
        this.logger.error(
          { service: "queue", error: error.message },
          "the job queue failed",
        ),
      );
      await boss.start();
      this.boss = boss;
      return boss;
    })();
    this.starting.catch(() => {
      this.starting = null;
    });
    return this.starting;
  }
}
