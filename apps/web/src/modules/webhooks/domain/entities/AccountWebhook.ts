import type {
  AccountWebhookDeliveryDTO,
  AccountWebhookDTO,
  AccountWebhookCreatedDTO,
  AccountWebhookSavedDTO,
  CreateAccountWebhookDTO,
  TestWebhookResponseDTO,
  UpdateAccountWebhookDTO,
} from "@pingo/shared-types";

export type AccountWebhook = AccountWebhookDTO;
export type AccountWebhookCreated = AccountWebhookCreatedDTO;
export type AccountWebhookSaved = AccountWebhookSavedDTO;
export type AccountWebhookDelivery = AccountWebhookDeliveryDTO;
export type CreateAccountWebhookInput = CreateAccountWebhookDTO;
export type UpdateAccountWebhookInput = UpdateAccountWebhookDTO;
export type AccountWebhookTestResult = TestWebhookResponseDTO;
