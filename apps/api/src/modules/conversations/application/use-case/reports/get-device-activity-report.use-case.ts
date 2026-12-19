import type { WorkCapacity } from "@shared/provider/work-capacity";
import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type {
  IConversationsRepository,
  ReportPeriod,
} from "@modules/conversations/domain/repository/conversations-repository.interface";
import type { IDevicesRepository } from "@modules/devices/domain/repository/devices-repository.interface";
import { type ReportDevice, reportDevices } from "./report-devices";

export interface DeviceActivityReportInput extends ReportPeriod {
  /** An IANA name, already checked. */
  timeZone: string;
  deviceId?: string | undefined;
}

export interface DeviceActivityDay {
  /** `YYYY-MM-DD` in the report's time zone. */
  day: string;
  /** Chats with a message that day. */
  chats: number;
  inbound: number;
  outbound: number;
}

export interface DeviceActivityReport {
  from: string;
  to: string;
  timeZone: string;
  /** Every device asked for; one with no message has no day. */
  devices: (ReportDevice & {
    inbound: number;
    outbound: number;
    days: DeviceActivityDay[];
  })[];
}

/** Chats and messages per day, per device, in the time zone asked. */
@injectable()
export class GetDeviceActivityReportUseCase {
  constructor(
    @inject(DI_TOKENS.WorkCapacity) private readonly capacity: WorkCapacity,
    @inject(DI_TOKENS.DevicesRepository)
    private readonly devices: IDevicesRepository,
    @inject(DI_TOKENS.ConversationsRepository)
    private readonly conversations: IConversationsRepository,
  ) {}

  async execute(
    accountId: string,
    input: DeviceActivityReportInput,
  ): Promise<DeviceActivityReport> {
    return this.capacity.run(accountId, "reports", () =>
      this.perform(accountId, input),
    );
  }

  private async perform(
    accountId: string,
    { from, to, timeZone, deviceId }: DeviceActivityReportInput,
  ): Promise<DeviceActivityReport> {
    const devices = await reportDevices(this.devices, accountId, deviceId);
    const rows = await this.conversations.dailyActivity(accountId, {
      from,
      to,
      timeZone,
      deviceId,
    });
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      timeZone,
      devices: devices.map((device) => {
        const days = rows
          .filter((row) => row.deviceId === device.deviceId)
          .map(({ deviceId: _deviceId, ...day }) => day);
        return {
          ...device,
          inbound: days.reduce((sum, day) => sum + day.inbound, 0),
          outbound: days.reduce((sum, day) => sum + day.outbound, 0),
          days,
        };
      }),
    };
  }
}
