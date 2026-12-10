import type {
  CreateScheduledMessageRequestDTO,
  ScheduledMessageDTO,
  ScheduledMessagesResponseDTO,
  UpdateScheduledMessageRequestDTO,
} from "@pingo/shared-types";
import { httpClient } from "@/core/http/httpClient";
import type { ScheduledMessageRepository } from "@/modules/conversations/domain/repositories/ScheduledMessageRepository";
import type {
  ScheduledMessage,
  ScheduledMessageDraft,
} from "@/modules/conversations/domain/entities/ScheduledMessage";

export class HttpScheduledMessageRepository implements ScheduledMessageRepository {
  async list(
    chatId: string,
    signal?: AbortSignal,
  ): Promise<ScheduledMessage[]> {
    const { items } = await httpClient.get<never, ScheduledMessagesResponseDTO>(
      `/chats/${chatId}/scheduled-messages`,
      { signal },
    );
    return items;
  }

  create(
    chatId: string,
    draft: ScheduledMessageDraft,
  ): Promise<ScheduledMessage> {
    return httpClient.post<
      never,
      ScheduledMessageDTO,
      CreateScheduledMessageRequestDTO
    >(`/chats/${chatId}/scheduled-messages`, draft);
  }

  update(
    id: string,
    draft: Partial<ScheduledMessageDraft>,
  ): Promise<ScheduledMessage> {
    return httpClient.patch<
      never,
      ScheduledMessageDTO,
      UpdateScheduledMessageRequestDTO
    >(`/scheduled-messages/${id}`, draft);
  }

  async cancel(id: string): Promise<void> {
    await httpClient.delete(`/scheduled-messages/${id}`);
  }
}
