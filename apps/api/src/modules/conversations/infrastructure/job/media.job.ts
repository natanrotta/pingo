import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { runOrAskAgain, type JobWorkers } from "@core/provider/queue";
import { ChannelRegistry } from "@modules/conversations/application/service/channel-registry.service";
import {
  FetchAvatarUseCase,
  StoreMessageMediaUseCase,
} from "@modules/conversations/application/use-case/media";
import type { IMessageMediaRepository } from "@modules/conversations/domain/repository/message-media-repository.interface";
import type { IDeviceEventsListener } from "@modules/events/domain/provider/device-events-listener.interface";
import type { IJobQueue } from "@shared/provider";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import type { IStorageProvider } from "@shared/provider/storage-provider.interface";

export const MEDIA_QUEUE = "media-store";
/** Files of a device copied in one job, one after the other. */
export const MEDIA_BATCH = 4;
/** Devices whose files are copied at once in each process. */
export const MEDIA_CONCURRENCY = 4;
/** A file being copied is hidden this long: the longest download fits in. A
 *  process that dies leaves it to the device's next job after that. */
export const MEDIA_LEASE_MS = 5 * 60_000;
/** Photos of a device fetched in one job, one after the other: the connector
 *  paces them (one every 3 s per number). */
export const AVATAR_BATCH = 4;
/** More photos due: the device's next job, this much later. */
export const AVATAR_PAUSE_MS = 15_000;
/** A photo is checked again after this, so a new one shows up. */
const AVATAR_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
const CATCH_UP_LIMIT = 10_000;

export interface MediaJob {
  deviceId: string;
}

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : "unknown";

/**
 * The files of the messages, copied in the cycle of the message itself: the
 * event that tells of a new message (from the connector, Meta's webhook or
 * Instagram's) asks for its device's `media-store` job, which copies the
 * device's pending files to the storage right away. A copy that fails is not
 * tried again: the file is FAILED and is read live while the channel keeps
 * it. The same job fetches the device's photos that are due (never fetched,
 * or not for a week). When the process starts listening, the devices with
 * pending files are asked for once. Without a storage nothing is copied.
 */
export class MediaJobs {
  constructor(
    private readonly queue: IJobQueue,
    private readonly media: IMessageMediaRepository,
    private readonly storage: Pick<IStorageProvider, "isConfigured">,
    private readonly store: Pick<StoreMessageMediaUseCase, "execute">,
    private readonly avatar: Pick<FetchAvatarUseCase, "execute">,
    private readonly avatarTypes: () => Parameters<
      IMessageMediaRepository["claimAvatarChecksInternal"]
    >[1],
    private readonly logger: Pick<ILoggerProvider, "warn" | "error">,
  ) {}

  ask(deviceId: string, runAt?: Date): Promise<void> {
    const job: MediaJob = { deviceId };
    return this.queue.enqueue(MEDIA_QUEUE, job, { key: deviceId, runAt });
  }

  /** A device has new events: its files may be waiting. */
  onEvent(deviceId: string): void {
    if (!this.storage.isConfigured()) return;
    void this.ask(deviceId).catch((error: unknown) =>
      this.logger.error(
        { job: MEDIA_QUEUE, deviceId, error: errorName(error) },
        "the files of a device were not asked for",
      ),
    );
  }

  /** The `media-store` job of a device. One that fails (the database, not a
   *  file: a file fails alone) asks for the device again a minute later. */
  run({ deviceId }: MediaJob, now = new Date()): Promise<void> {
    return runOrAskAgain(
      () => this.copy(deviceId, now),
      (runAt) => this.ask(deviceId, runAt),
      (error) =>
        this.logger.error(
          { job: MEDIA_QUEUE, deviceId, error: errorName(error) },
          "the files of a device failed",
        ),
    );
  }

  private async copy(deviceId: string, now: Date): Promise<void> {
    if (!this.storage.isConfigured()) return;
    const claimed = await this.media.claimPendingInternal(
      deviceId,
      now,
      MEDIA_BATCH,
      new Date(now.getTime() + MEDIA_LEASE_MS),
    );
    for (const { messageId } of claimed) {
      try {
        await this.store.execute(messageId);
      } catch (error) {
        await this.media.settleInternal(messageId, "FAILED");
        this.logger.warn(
          { messageId, error: errorName(error) },
          "the file of a message was not stored",
        );
      }
    }
    const photos = await this.fetchAvatars(deviceId, now);
    if (claimed.length === MEDIA_BATCH) {
      await this.ask(deviceId);
    } else if (photos === AVATAR_BATCH) {
      await this.ask(deviceId, new Date(Date.now() + AVATAR_PAUSE_MS));
    }
  }

  /** Asks once for every device with pending files. */
  async catchUp(): Promise<void> {
    if (!this.storage.isConfigured()) return;
    for (const { deviceId, dueAt } of await this.media.pendingDevicesInternal(
      CATCH_UP_LIMIT,
    )) {
      await this.ask(deviceId, dueAt);
    }
  }

  /**
   * The photos of the device's groups and people (on their contacts): a few
   * that were never fetched, or not for a week. Taking one moves its
   * `avatar_checked_at`, so a failure waits for the next week, and loses
   * nothing that it had. How many were taken.
   */
  private async fetchAvatars(deviceId: string, now: Date): Promise<number> {
    const chatIds = await this.media.claimAvatarChecksInternal(
      deviceId,
      this.avatarTypes(),
      new Date(now.getTime() - AVATAR_INTERVAL_MS),
      now,
      AVATAR_BATCH,
    );
    for (const chatId of chatIds) {
      try {
        await this.avatar.execute(chatId);
      } catch (error) {
        this.logger.warn(
          { chatId, error: errorName(error) },
          "the photo of a chat was not fetched",
        );
      }
    }
    return chatIds.length;
  }
}

/** Runs the media jobs in this process, asked for by every new event; returns
 *  how to stop listening. */
export async function startMediaJobs(
  workers: JobWorkers,
  logger: Pick<ILoggerProvider, "warn" | "error">,
): Promise<() => void> {
  const jobs = new MediaJobs(
    container.resolve<IJobQueue>(DI_TOKENS.JobQueue),
    container.resolve<IMessageMediaRepository>(
      DI_TOKENS.MessageMediaRepository,
    ),
    container.resolve<IStorageProvider>(DI_TOKENS.StorageProvider),
    container.resolve(StoreMessageMediaUseCase),
    container.resolve(FetchAvatarUseCase),
    () => container.resolve(ChannelRegistry).withAvatars(),
    logger,
  );
  await workers.work<MediaJob>(
    MEDIA_QUEUE,
    { concurrency: MEDIA_CONCURRENCY },
    (job) => jobs.run(job),
  );
  const catchUp = () =>
    void jobs
      .catchUp()
      .catch((error: unknown) =>
        logger.error(
          { job: MEDIA_QUEUE, error: errorName(error) },
          "the files were not caught up",
        ),
      );
  const unsubscribe = container
    .resolve<IDeviceEventsListener>(DI_TOKENS.DeviceEventsListener)
    .subscribe((deviceId) => jobs.onEvent(deviceId), catchUp);
  catchUp();
  return unsubscribe;
}
