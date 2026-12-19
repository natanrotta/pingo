/** Asks for a refresh of the device's profile, done by a job in seconds. */
export interface IDeviceProfileQueue {
  refresh(deviceId: string, replaceAvatarBefore?: number): Promise<void>;
}
