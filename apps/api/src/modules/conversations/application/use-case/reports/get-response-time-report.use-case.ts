import type { WorkCapacity } from "@shared/provider/work-capacity";
import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type {
  IConversationsRepository,
  ReportPeriod,
  ResponseTimeStats,
} from "@modules/conversations/domain/repository/conversations-repository.interface";
import type { IDevicesRepository } from "@modules/devices/domain/repository/devices-repository.interface";
import { type ReportDevice, reportDevices } from "./report-devices";

export interface ResponseTimeReportInput extends ReportPeriod {
  deviceId?: string | undefined;
}

export interface ResponseTimeReport {
  from: string;
  to: string;
  total: ResponseTimeStats;
  /** Only the devices where somebody wrote in the period. */
  devices: (ReportDevice & ResponseTimeStats)[];
}

const rounded = (stats: ResponseTimeStats): ResponseTimeStats => ({
  ...stats,
  averageSeconds:
    stats.averageSeconds === null ? null : Math.round(stats.averageSeconds),
  medianSeconds:
    stats.medianSeconds === null ? null : Math.round(stats.medianSeconds),
});

/** How long people waited for the first answer, in the account and in each
 *  device. The rules of a wait are the repository's (`responseTimes`). */
@injectable()
export class GetResponseTimeReportUseCase {
  constructor(
    @inject(DI_TOKENS.WorkCapacity) private readonly capacity: WorkCapacity,
    @inject(DI_TOKENS.DevicesRepository)
    private readonly devices: IDevicesRepository,
    @inject(DI_TOKENS.ConversationsRepository)
    private readonly conversations: IConversationsRepository,
  ) {}

  async execute(
    accountId: string,
    input: ResponseTimeReportInput,
  ): Promise<ResponseTimeReport> {
    return this.capacity.run(accountId, "reports", () =>
      this.perform(accountId, input),
    );
  }

  private async perform(
    accountId: string,
    { from, to, deviceId }: ResponseTimeReportInput,
  ): Promise<ResponseTimeReport> {
    const devices = await reportDevices(this.devices, accountId, deviceId);
    const { total, byDevice } = await this.conversations.responseTimes(
      accountId,
      { from, to, deviceId },
    );
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      total: rounded(total),
      devices: byDevice.flatMap(({ deviceId: id, ...stats }) => {
        const device = devices.find((one) => one.deviceId === id);
        // Deleted since the query: its numbers stay in the total.
        return device ? [{ ...device, ...rounded(stats) }] : [];
      }),
    };
  }
}
