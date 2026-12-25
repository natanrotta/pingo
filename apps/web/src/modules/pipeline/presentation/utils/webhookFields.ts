import {
  PIPELINE_WEBHOOK_LIMITS,
  type PipelineWebhookField,
} from "@pingo/shared-types";
import type {
  CustomField,
  CustomFieldTemplate,
  RecordKind,
} from "@/modules/custom-fields";
import type { PipelineWebhookFieldMap } from "@/modules/pipeline/domain/entities/Pipeline";

/** What a line of the mapping fills: a field of the contact's own, or a custom
 *  one of the contact or of the deal. */
export type WebhookTarget =
  | { field: PipelineWebhookField }
  | { kind: RecordKind; templateId: string; fieldId: string };

export type WebhookCustomTarget = Exclude<
  WebhookTarget,
  { field: PipelineWebhookField }
>;

export const isCustomTarget = (
  target: WebhookTarget,
): target is WebhookCustomTarget => "fieldId" in target;

export const targetOf = (line: PipelineWebhookFieldMap): WebhookTarget =>
  "fieldId" in line
    ? { kind: line.kind, templateId: line.templateId, fieldId: line.fieldId }
    : { field: line.field };

/** Two lines never fill the same one. */
export const targetKey = (target: WebhookTarget): string =>
  isCustomTarget(target) ? `${target.kind}:${target.fieldId}` : target.field;

export interface FoundCustomField {
  template: CustomFieldTemplate;
  field: CustomField;
}

/** Undefined when the template, or the field, was deleted. */
export function findCustomField(
  templates: readonly CustomFieldTemplate[] | undefined,
  { templateId, fieldId }: WebhookCustomTarget,
): FoundCustomField | undefined {
  const template = templates?.find(({ id }) => id === templateId);
  const field = template?.fields.find(({ id }) => id === fieldId);
  return template && field ? { template, field } : undefined;
}

const plain = (text: string): string =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export const matchesSearch = (search: string, ...texts: string[]): boolean =>
  texts.some((text) => plain(text).includes(plain(search)));

/** The JSON key a field suggests: "Data de nascimento" → `data_de_nascimento`,
 *  numbered when another line reads that one. */
export function suggestedKey(
  label: string,
  taken: readonly string[] = [],
): string {
  const base = plain(label)
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, PIPELINE_WEBHOOK_LIMITS.keyMax);
  if (!base) return base;
  let key = base;
  for (let n = 2; taken.includes(key); n++) {
    const suffix = `_${n}`;
    key = `${base.slice(0, PIPELINE_WEBHOOK_LIMITS.keyMax - suffix.length)}${suffix}`;
  }
  return key;
}

/** What a sender would write for the field, in the example and in the test. */
export function sampleCustomValue(field: CustomField | undefined): unknown {
  const labels = (field?.options ?? [])
    .filter((option) => !option.isArchived)
    .map((option) => option.label);
  switch (field?.type) {
    case "NUMBER":
      return 10;
    case "MONETARY":
      return 1500.5;
    case "PHONE":
      return "+5548999998888";
    case "DATE":
      return "2026-01-31";
    case "HOUR":
      return "14:30";
    case "OPTION":
      return labels[0] ?? "";
    case "MULTI_OPTION":
      return labels.slice(0, 2);
    default:
      return "Exemplo";
  }
}
