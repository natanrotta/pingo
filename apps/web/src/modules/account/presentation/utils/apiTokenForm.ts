import type { ValidationSchema } from "@/shared/hooks/useFormState";
import type {
  ApiTokenAgentAccess,
  CreateApiTokenInput,
} from "@/modules/account/domain/entities/ApiToken";

export type ApiTokenForm = {
  name: string;
  /** Every agent of the account, or only the chosen ones. */
  agentAccess: ApiTokenAgentAccess;
  agentIds: string[];
};

/** A token only says who connects: what each agent may do is its policy. */
export const INITIAL_API_TOKEN_FORM: ApiTokenForm = {
  name: "",
  agentAccess: "all",
  agentIds: [],
};

export const apiTokenValidators: ValidationSchema<ApiTokenForm> = {
  name: (value) => (value.trim() ? null : "required"),
  agentIds: (value, form) =>
    form.agentAccess === "selected" && value.length === 0 ? "required" : null,
};

export function buildApiTokenInput(form: ApiTokenForm): CreateApiTokenInput {
  return form.agentAccess === "selected"
    ? {
        name: form.name.trim(),
        agentAccess: "selected",
        agentIds: form.agentIds,
      }
    : { name: form.name.trim(), agentAccess: "all" };
}
