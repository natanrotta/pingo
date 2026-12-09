import { inject, injectable } from "tsyringe";
import type { ScheduledMessagesResponseDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { failureTextIn } from "@modules/conversations/application/service/scheduled-message-errors";
import type { IScheduledMessagesRepository } from "@modules/conversations/domain/repository/scheduled-messages-repository.interface";

/**
 * What a chat shows above its composer: its messages that wait and the ones
 * that failed, the earliest first. A chat of another account, or one that
 * does not exist, has none.
 */
@injectable()
export class ListScheduledMessagesUseCase {
  constructor(
    @inject(DI_TOKENS.ScheduledMessagesRepository)
    private readonly scheduled: IScheduledMessagesRepository,
  ) {}

  async execute(
    accountId: string,
    chatId: string,
    language: string,
  ): Promise<ScheduledMessagesResponseDTO> {
    const rows = await this.scheduled.listOpenByChat(accountId, chatId);
    const errorText = failureTextIn(language);
    return { items: rows.map((row) => row.toJSON(errorText)) };
  }
}
