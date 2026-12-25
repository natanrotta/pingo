import {
  AGENT_EVENT_TYPES,
  AI_ACTION_GROUPS,
  AI_ACTION_KINDS,
  DEFAULT_AGENT_HEARS,
  DEFAULT_AGENT_POLICY,
  type AiActionKindDefinition,
} from "@pingo/shared-types";
import type { Scope } from "@/shared/components/forms/ScopeField";
import type { ValidationSchema } from "@/shared/hooks/useFormState";
import type {
  Agent,
  AgentHears,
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
  /** Where what wakes it goes; empty when it takes that itself. */
  responseWebhookUrl: string;
  hears: AgentHears;
  /** Also what is with nobody: of everything, or of what is chosen. */
  unassigned: boolean;
  pipelineScope: Scope;
  pipelineIds: string[];
  deviceScope: Scope;
  deviceIds: string[];
  confirmsDone: boolean;
};

export type AgentFormErrors = Partial<Record<keyof AgentForm, string>>;
export type SetAgentField = <Field extends keyof AgentForm>(
  field: Field,
  value: AgentForm[Field],
) => void;

export const INITIAL_AGENT_FORM: AgentForm = {
  name: "",
  color: 0,
  active: true,
  policy: DEFAULT_AGENT_POLICY,
  responseWebhookUrl: "",
  hears: DEFAULT_AGENT_HEARS,
  unassigned: false,
  pipelineScope: "all",
  pipelineIds: [],
  deviceScope: "all",
  deviceIds: [],
  confirmsDone: false,
};

const scopeOf = (ids: string[]): Scope => (ids.length > 0 ? "selected" : "all");

export function agentToForm(agent: Agent): AgentForm {
  const { unassigned, pipelineIds, deviceIds } = agent.reach;
  return {
    name: agent.name,
    color: agent.color,
    active: agent.active,
    policy: agent.policy,
    responseWebhookUrl: agent.responseWebhookUrl ?? "",
    hears: agent.hears,
    unassigned,
    pipelineScope: scopeOf(pipelineIds),
    pipelineIds,
    deviceScope: scopeOf(deviceIds),
    deviceIds,
    confirmsDone: agent.confirmsDone,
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
  pipelineIds: (value, form) =>
    form.unassigned && form.pipelineScope === "selected" && value.length === 0
      ? "required"
      : null,
  deviceIds: (value, form) =>
    form.unassigned && form.deviceScope === "selected" && value.length === 0
      ? "required"
      : null,
};

const webhookOf = (form: AgentForm): string | null =>
  form.responseWebhookUrl.trim() || null;

const reachOf = (form: AgentForm): Agent["reach"] => ({
  unassigned: form.unassigned,
  pipelineIds: form.pipelineScope === "selected" ? form.pipelineIds : [],
  deviceIds: form.deviceScope === "selected" ? form.deviceIds : [],
});

const isSameChoice = (one: string[], other: string[]): boolean =>
  one.length === other.length && one.every((id) => other.includes(id));

const isSameReach = (one: Agent["reach"], other: Agent["reach"]): boolean =>
  one.unassigned === other.unassigned &&
  isSameChoice(one.pipelineIds, other.pipelineIds) &&
  isSameChoice(one.deviceIds, other.deviceIds);

export function buildCreateAgentInput(form: AgentForm): CreateAgentInput {
  return {
    name: form.name.trim(),
    color: form.color,
    active: form.active,
    policy: form.policy,
    responseWebhookUrl: webhookOf(form),
    hears: form.hears,
    reach: reachOf(form),
    confirmsDone: form.confirmsDone,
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
  const heard = AGENT_EVENT_TYPES.filter(
    (type) => form.hears[type] !== agent.hears[type],
  );
  if (heard.length > 0) {
    input.hears = Object.fromEntries(
      heard.map((type) => [type, form.hears[type]]),
    );
  }
  const reach = reachOf(form);
  if (!isSameReach(reach, agent.reach)) input.reach = reach;
  if (form.confirmsDone !== agent.confirmsDone) {
    input.confirmsDone = form.confirmsDone;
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
