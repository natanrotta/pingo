import type {
  EventOperations,
  EventOperationsFilter,
} from "@pingo/shared-types";
import type { AccountEventType } from "@pingo/shared-types";
import type {
  AccountWebhook,
  AccountWebhookCreated,
  AccountWebhookDelivery,
  AccountWebhookSaved,
  AccountWebhookTestResult,
  CreateAccountWebhookInput,
  UpdateAccountWebhookInput,
} from "@/modules/webhooks/domain/entities/AccountWebhook";

export interface AccountWebhookRepository {
  operations(
    filter: EventOperationsFilter,
    signal?: AbortSignal,
  ): Promise<EventOperations>;
  list(signal?: AbortSignal): Promise<AccountWebhook[]>;
  /** The secret is returned exactly once. */
  create(input: CreateAccountWebhookInput): Promise<AccountWebhookCreated>;
  /** Another URL has another secret, returned exactly once. */
  update(
    id: string,
    input: UpdateAccountWebhookInput,
  ): Promise<AccountWebhookSaved>;
  delete(id: string): Promise<void>;
  /** Sends the example of an event to the saved URL, now. */
  test(
    id: string,
    eventType: AccountEventType,
  ): Promise<AccountWebhookTestResult>;
  /** What was given up, the newest first. */
  listFailed(
    id: string,
    signal?: AbortSignal,
  ): Promise<AccountWebhookDelivery[]>;
  /** One of them again, or every one; how many go out. */
  resend(id: string, deliveryId?: string): Promise<number>;
}
