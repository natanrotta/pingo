import {
  PIPELINE_WEBHOOK_FIELDS,
  PIPELINE_WEBHOOK_LIMITS,
} from "@pingo/shared-types";
import type {
  PipelineStage,
  PipelineWebhook,
  PipelineWebhookField,
  PipelineWebhookFieldMap,
  PipelineWebhookMode,
  SavePipelineWebhookInput,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { resolveApiUrl } from "@/shared/utils/apiUrl";

/** Where a platform posts: `<api>/hooks/<publicId>`. */
export function webhookUrl(publicId: string): string {
  return `${resolveApiUrl()}/hooks/${publicId}`;
}

/** The value each field takes in the example and in the test. */
const SAMPLE_VALUES: Record<PipelineWebhookField, string> = {
  name: "Ana Souza",
  phone: "+5548999998888",
  email: "ana@exemplo.com",
};

/** A JSON object with a sample value under each mapped key; a dotted key
 *  (`lead.telefone`) is a path into nested objects. */
export function samplePayload(
  fields: readonly PipelineWebhookFieldMap[],
): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const { key, field } of fields) {
    const path = key.split(".").filter(Boolean);
    const last = path.pop();
    if (!last) continue;
    let node = root;
    for (const part of path) {
      const next = node[part];
      if (typeof next === "object" && next !== null && !Array.isArray(next)) {
        node = next as Record<string, unknown>;
      } else {
        const created: Record<string, unknown> = {};
        node[part] = created;
        node = created;
      }
    }
    node[last] = SAMPLE_VALUES[field];
  }
  return root;
}

/** The request a platform makes: the line, the headers and the body. */
export function sampleRequest(
  url: string,
  token: string | null,
  payload: Record<string, unknown>,
): string {
  return [
    `POST ${url}`,
    ...(token ? [`Authorization: Bearer ${token}`] : []),
    "Content-Type: application/json",
    "",
    JSON.stringify(payload, null, 2),
  ].join("\n");
}

/** The stage a new webhook's deals enter: the first after Base, or Base. */
export function defaultStageId(
  stages: readonly PipelineStage[],
): string | null {
  const open = stages.filter((stage) => stage.kind !== "EXIT");
  return (open.find((stage) => stage.kind === "CUSTOM") ?? open[0])?.id ?? null;
}

/** One line of the form's mapping; `rowId` keeps its place as lines go. */
export interface WebhookRow {
  rowId: number;
  key: string;
  field: PipelineWebhookField;
}

export interface WebhookDraft {
  name: string;
  mode: PipelineWebhookMode;
  pipelineId: string;
  /** May be a stage of another origin, after the origin changed: the form
   *  then offers the new origin's first one. */
  stageId: string | null;
  rows: WebhookRow[];
  contactTagIds: string[];
  dealTagIds: string[];
  reuseContact: boolean;
  requireToken: boolean;
}

const DEFAULT_KEYS: Record<PipelineWebhookField, string> = {
  name: "nome",
  phone: "telefone",
  email: "email",
};

/** A new webhook: a contact and a deal, the three usual keys, reusing the
 *  contact, with no token. */
export function newWebhookDraft(
  pipelineId: string,
  stages: readonly PipelineStage[],
): WebhookDraft {
  return {
    name: "",
    mode: "CONTACT_AND_DEAL",
    pipelineId,
    stageId: defaultStageId(stages),
    rows: PIPELINE_WEBHOOK_FIELDS.map((field, index) => ({
      rowId: index,
      key: DEFAULT_KEYS[field],
      field,
    })),
    contactTagIds: [],
    dealTagIds: [],
    reuseContact: true,
    requireToken: false,
  };
}

export function webhookDraftOf(webhook: PipelineWebhook): WebhookDraft {
  return {
    name: webhook.name,
    mode: webhook.mode,
    pipelineId: webhook.pipelineId,
    stageId: webhook.stageId,
    rows: webhook.fields.map((line, index) => ({ rowId: index, ...line })),
    contactTagIds: webhook.contactTagIds,
    dealTagIds: webhook.dealTagIds,
    reuseContact: webhook.reuseContact,
    requireToken: webhook.token !== null,
  };
}

/** The first field no line fills yet; `null` when all three are taken. */
export function nextFreeField(
  rows: readonly WebhookRow[],
): PipelineWebhookField | null {
  return (
    PIPELINE_WEBHOOK_FIELDS.find(
      (field) => !rows.some((row) => row.field === field),
    ) ?? null
  );
}

/** What stops a save, as keys of the `pipeline` namespace. */
export interface WebhookDraftProblems {
  name?: string;
  fields?: string;
  /** The rows whose key is empty or too long. */
  rowIds: number[];
  stage?: string;
}

export function webhookDraftProblems(
  draft: WebhookDraft,
  stageId: string | null,
): WebhookDraftProblems {
  const name = draft.name.trim();
  const rowIds = draft.rows
    .filter((row) => {
      const key = row.key.trim();
      return key.length === 0 || key.length > PIPELINE_WEBHOOK_LIMITS.keyMax;
    })
    .map((row) => row.rowId);
  const reachable = draft.rows.some(
    (row) => row.field === "phone" || row.field === "email",
  );
  return {
    ...(name.length === 0 ? { name: "webhooks.form.errors.name" } : {}),
    ...(reachable ? {} : { fields: "webhooks.form.errors.reachable" }),
    rowIds,
    ...(draft.mode === "CONTACT_AND_DEAL" && !stageId
      ? { stage: "webhooks.form.errors.stage" }
      : {}),
  };
}

export const hasProblems = (problems: WebhookDraftProblems): boolean =>
  Boolean(problems.name || problems.fields || problems.stage) ||
  problems.rowIds.length > 0;

/** The body of the create or the save. `movedFrom`: the origin it is in now
 *  (a save names the origin only when it changes). */
export function webhookSaveInput(
  draft: WebhookDraft,
  stageId: string | null,
  movedFrom?: string,
): SavePipelineWebhookInput {
  const isDeal = draft.mode === "CONTACT_AND_DEAL";
  return {
    ...(movedFrom !== undefined && movedFrom !== draft.pipelineId
      ? { pipelineId: draft.pipelineId }
      : {}),
    name: draft.name.trim(),
    mode: draft.mode,
    stageId: isDeal ? stageId : null,
    fields: draft.rows.map(({ key, field }) => ({ key: key.trim(), field })),
    contactTagIds: draft.contactTagIds,
    dealTagIds: isDeal ? draft.dealTagIds : [],
    reuseContact: draft.reuseContact,
    requireToken: draft.requireToken,
  };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "há 42 min", "há 3 dias"; `null` under a minute ("agora"). */
export function timeAgo(
  iso: string,
  now: number,
  locale: string,
): string | null {
  const elapsed = Math.max(0, now - new Date(iso).getTime());
  if (elapsed < MINUTE) return null;
  const format = new Intl.RelativeTimeFormat(locale, {
    numeric: "always",
    style: "short",
  });
  if (elapsed < HOUR)
    return format.format(-Math.floor(elapsed / MINUTE), "minute");
  if (elapsed < DAY) return format.format(-Math.floor(elapsed / HOUR), "hour");
  return format.format(-Math.floor(elapsed / DAY), "day");
}
