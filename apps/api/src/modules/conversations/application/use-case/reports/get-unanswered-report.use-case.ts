import type { WorkCapacity } from "@shared/provider/work-capacity";
import { inject, injectable } from "tsyringe";
import type {
  AssigneeDTO,
  AssigneeFilter,
  DeviceType,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type {
  IConversationsRepository,
  ReportPeriod,
} from "@modules/conversations/domain/repository/conversations-repository.interface";
import type { IDevicesRepository } from "@modules/devices/domain/repository/devices-repository.interface";
import { reportDevices } from "./report-devices";

export interface UnansweredReportInput {
  deviceId?: string | undefined;
  /** Only who waits since a moment of this period. */
  since?: Partial<ReportPeriod> | undefined;
  /** Who has them; without it, everyone. */
  assignee?: AssigneeFilter | undefined;
  includeGroups: boolean;
  limit: number;
}

export interface UnansweredChat {
  chatId: string;
  deviceId: string;
  type: DeviceType;
  jid: string | null;
  name: string | null;
  phone: string | null;
  contactId: string | null;
  isGroup: boolean;
  waitingSince: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  /** Official and Instagram: when a plain message can no longer be sent. */
  windowClosesAt: string | null;
  assignee: AssigneeDTO | null;
}

export interface UnansweredReport {
  /** Every chat that waits, not only the ones listed. */
  total: number;
  /** The longest wait first. */
  oldest: UnansweredChat[];
  hasMore: boolean;
}

/** The conversations where a person wrote last and nobody answered: the
 *  "waiting" tab of the inbox, counted, with the ones that wait the longest. */
@injectable()
export class GetUnansweredReportUseCase {
  constructor(
    @inject(DI_TOKENS.WorkCapacity) private readonly capacity: WorkCapacity,
    @inject(DI_TOKENS.DevicesRepository)
    private readonly devices: IDevicesRepository,
    @inject(DI_TOKENS.ConversationsRepository)
    private readonly conversations: IConversationsRepository,
  ) {}

  async execute(
    accountId: string,
    input: UnansweredReportInput,
  ): Promise<UnansweredReport> {
    return this.capacity.run(accountId, "reports", () =>
      this.perform(accountId, input),
    );
  }

  private async perform(
    accountId: string,
    { deviceId, since, assignee, includeGroups, limit }: UnansweredReportInput,
  ): Promise<UnansweredReport> {
    if (deviceId) await reportDevices(this.devices, accountId, deviceId);
    const { total, chats } = await this.conversations.listUnanswered(
      accountId,
      { deviceId, since, assignee, includeGroups, limit },
    );
    return {
      total,
      oldest: chats.map((preview) => {
        const chat = preview.toJSON();
        return {
          chatId: chat.id,
          deviceId: chat.deviceId,
          type: chat.type,
          jid: chat.jid,
          name: chat.name,
          phone: chat.phone,
          contactId: chat.contactId,
          isGroup: chat.isGroup,
          waitingSince: chat.waitingSince,
          lastMessageAt: chat.lastMessageAt,
          unreadCount: chat.unreadCount,
          windowClosesAt: chat.windowClosesAt,
          assignee: chat.assignee,
        };
      }),
      hasMore: total > chats.length,
    };
  }
}
