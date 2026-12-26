import { accountEventKind, type AccountEventType } from "@pingo/shared-types";
import type { Scope } from "@/shared/components/forms/ScopeField";
import type { ValidationSchema } from "@/shared/hooks/useFormState";
import { validateWebhookUrl } from "@/shared/utils/webhookUrl";
import type {
  AccountWebhook,
  CreateAccountWebhookInput,
} from "@/modules/webhooks/domain/entities/AccountWebhook";

export type WebhookForm = {
  url: string;
  eventTypes: AccountEventType[];
  /** The deals of every pipeline, or only of the chosen ones. */
  scope: Scope;
  pipelineIds: string[];
};

export const toWebhookForm = (webhook: AccountWebhook | null): WebhookForm => ({
  url: webhook?.url ?? "",
  eventTypes: webhook?.eventTypes ?? [],
  scope: webhook?.pipelineIds.length ? "selected" : "all",
  pipelineIds: webhook?.pipelineIds ?? [],
});

const hearsDeals = (eventTypes: readonly AccountEventType[]): boolean =>
  eventTypes.some((type) => accountEventKind(type) === "deal");

/** The pipelines only filter what is about a deal. */
export const needsPipelines = (form: WebhookForm): boolean =>
  form.scope === "selected" && hearsDeals(form.eventTypes);

export const webhookValidators: ValidationSchema<WebhookForm> = {
  url: (value) =>
    value.trim() && validateWebhookUrl(value) === null ? null : "invalid_url",
  eventTypes: (value) => (value.length > 0 ? null : "required"),
  pipelineIds: (value, form) =>
    needsPipelines(form) && value.length === 0 ? "required" : null,
};

export const toWebhookInput = (
  form: WebhookForm,
): Required<CreateAccountWebhookInput> => ({
  url: form.url.trim(),
  eventTypes: form.eventTypes,
  pipelineIds: needsPipelines(form) ? form.pipelineIds : [],
});
