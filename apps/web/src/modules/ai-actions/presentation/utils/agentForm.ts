import {
  AI_ACTION_GROUPS,
  AI_ACTION_KINDS,
  DEFAULT_AGENT_POLICY,
  type AiActionKindDefinition,
} from "@pingo/shared-types";
import type { ValidationSchema } from "@/shared/hooks/useFormState";
import type {
  Agent,
  AgentPolicy,
  AiActionGroup,
  AiActionKind,
  CreateAgentInput,
  UpdateAgentInput,
} from "@/modules/ai-actions/domain/entities/Agent";

export type AgentForm = {
  name: string;
  color: number;
  active: boolean;
  policy: AgentPolicy;
  /** Where the answer of an approval goes; empty when the agent has none. */
  responseWebhookUrl: string;
};

export const INITIAL_AGENT_FORM: AgentForm = {
  name: "",
  color: 0,
  active: true,
  policy: DEFAULT_AGENT_POLICY,
  responseWebhookUrl: "",
};

export function agentToForm(agent: Agent): AgentForm {
  return {
    name: agent.name,
    color: agent.color,
    active: agent.active,
    policy: agent.policy,
    responseWebhookUrl: agent.responseWebhookUrl ?? "",
  };
}

const isHttpsUrl = (value: string): boolean => {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};

export const agentValidators: ValidationSchema<AgentForm> = {
  name: (value) => (value.trim() ? null : "required"),
  responseWebhookUrl: (value) =>
    !value.trim() || isHttpsUrl(value.trim()) ? null : "invalid",
};

const webhookOf = (form: AgentForm): string | null =>
  form.responseWebhookUrl.trim() || null;

export function buildCreateAgentInput(form: AgentForm): CreateAgentInput {
  return {
    name: form.name.trim(),
    color: form.color,
    active: form.active,
    policy: form.policy,
    responseWebhookUrl: webhookOf(form),
  };
}

/** Only what changed: an untouched webhook keeps its secret. */
export function buildUpdateAgentInput(
  agent: Agent,
  form: AgentForm,
): UpdateAgentInput {
  const input: UpdateAgentInput = {};
  const name = form.name.trim();
  if (name !== agent.name) input.name = name;
  if (form.color !== agent.color) input.color = form.color;
  if (form.active !== agent.active) input.active = form.active;
  const changed = AI_ACTION_KINDS.filter(
    ({ key }) => form.policy[key] !== agent.policy[key],
  );
  if (changed.length > 0) {
    input.policy = Object.fromEntries(
      changed.map(({ key }) => [key, form.policy[key]]),
    );
  }
  if (webhookOf(form) !== agent.responseWebhookUrl) {
    input.responseWebhookUrl = webhookOf(form);
  }
  return input;
}

/** How many actions wait for an approval and how many are refused. */
export function policySummary(policy: AgentPolicy): {
  approval: number;
  blocked: number;
} {
  const count = (mode: string) =>
    AI_ACTION_KINDS.filter(({ key }) => policy[key] === mode).length;
  return { approval: count("approval"), blocked: count("blocked") };
}

export interface PolicyRow {
  kind: AiActionKindDefinition & { key: AiActionKind };
  label: string;
  description: string;
}

export interface PolicyGroup {
  group: AiActionGroup;
  rows: PolicyRow[];
}

const fold = (text: string): string =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** The catalog by group, in its order, keeping the rows a search matches. */
export function policyGroups(
  search: string,
  textOf: (kind: AiActionKind) => { label: string; description: string },
): PolicyGroup[] {
  const query = fold(search.trim());
  return AI_ACTION_GROUPS.map((group) => ({
    group,
    rows: AI_ACTION_KINDS.filter((kind) => kind.group === group)
      .map((kind) => ({ kind, ...textOf(kind.key) }))
      .filter(
        ({ label, description }) =>
          !query ||
          fold(label).includes(query) ||
          fold(description).includes(query),
      ),
  })).filter(({ rows }) => rows.length > 0);
}
