import type { IDeviceProfileQueue } from "@modules/devices/domain/provider/device-profile-queue.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** A committed registration must still return its one-time webhook secret if the queue is down. */
export async function refreshConnectedProfile(
  queue: IDeviceProfileQueue,
  logger: ILoggerProvider,
  deviceId: string,
): Promise<void> {
  try {
    await queue.refresh(deviceId);
  } catch {
    logger.warn({ deviceId }, "could not queue the connected device profile");
  }
}
