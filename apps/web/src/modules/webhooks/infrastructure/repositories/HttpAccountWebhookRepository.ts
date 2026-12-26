import type {
  EventOperations,
  EventOperationsFilter,
} from "@pingo/shared-types";
import type {
  AccountEventType,
  ResendAllDeliveriesDTO,
  TestAccountWebhookDTO,
} from "@pingo/shared-types";
import { httpClient } from "@/core/http/httpClient";
import type {
  AccountWebhook,
  AccountWebhookCreated,
  AccountWebhookDelivery,
  AccountWebhookSaved,
  AccountWebhookTestResult,
  CreateAccountWebhookInput,
  UpdateAccountWebhookInput,
} from "@/modules/webhooks/domain/entities/AccountWebhook";
import type { AccountWebhookRepository } from "@/modules/webhooks/domain/repositories/AccountWebhookRepository";

export class HttpAccountWebhookRepository implements AccountWebhookRepository {
  operations(
    filter: EventOperationsFilter,
    signal?: AbortSignal,
  ): Promise<EventOperations> {
    return httpClient.get<never, EventOperations>(
      "/account-webhooks/operations",
      { params: filter, signal },
    );
  }
  list(signal?: AbortSignal): Promise<AccountWebhook[]> {
    return httpClient.get<never, AccountWebhook[]>("/account-webhooks", {
      signal,
    });
  }

  create(input: CreateAccountWebhookInput): Promise<AccountWebhookCreated> {
    return httpClient.post<CreateAccountWebhookInput, AccountWebhookCreated>(
      "/account-webhooks",
      input,
    );
  }

  update(
    id: string,
    input: UpdateAccountWebhookInput,
  ): Promise<AccountWebhookSaved> {
    return httpClient.patch<UpdateAccountWebhookInput, AccountWebhookSaved>(
      `/account-webhooks/${id}`,
      input,
    );
  }

  delete(id: string): Promise<void> {
    return httpClient.delete<never, void>(`/account-webhooks/${id}`);
  }

  test(
    id: string,
    eventType: AccountEventType,
  ): Promise<AccountWebhookTestResult> {
    return httpClient.post<TestAccountWebhookDTO, AccountWebhookTestResult>(
      `/account-webhooks/${id}/test`,
      { eventType },
    );
  }

  listFailed(
    id: string,
    signal?: AbortSignal,
  ): Promise<AccountWebhookDelivery[]> {
    return httpClient.get<never, AccountWebhookDelivery[]>(
      `/account-webhooks/${id}/deliveries`,
      { signal },
    );
  }

  async resend(id: string, deliveryId?: string): Promise<number> {
    const { resent } = deliveryId
      ? await httpClient.post<never, ResendAllDeliveriesDTO>(
          `/account-webhooks/${id}/deliveries/${deliveryId}/resend`,
        )
      : await httpClient.post<never, ResendAllDeliveriesDTO>(
          `/account-webhooks/${id}/deliveries/resend`,
        );
    return resent;
  }
}
