import { inject, injectable } from "tsyringe";
import {
  type CustomFieldValue,
  isPipelineWebhookCustomLine,
  MAX_CUSTOM_TEMPLATES_PER_RECORD,
  type PipelineWebhookCustomResultDTO,
  type PipelineWebhookFieldMapDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { CustomFieldTemplate } from "@modules/custom-fields/domain/entity/custom-field-template.entity";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import type {
  IRecordCustomFieldsRepository,
  RecordCustomFields,
  RecordRef,
} from "@modules/custom-fields/domain/repository/record-custom-fields-repository.interface";
import type { CustomValueWrite } from "@modules/custom-fields/domain/value-object/custom-field-value";
import type { RecordKind } from "@modules/custom-fields/domain/value-object/record-kind";
import { AppError } from "@shared/error";
import { webhookValueAt } from "./pipeline-webhook-contact.builder";
import { readWebhookCustomValue } from "./pipeline-webhook-custom-value";

type Payload = Record<string, unknown>;
type Lines = PipelineWebhookFieldMapDTO[];

const NOTHING: RecordCustomFields = { templates: [], values: new Map() };

/** What each line does to a record. One that exists only gains what it lacks,
 *  like the rest of a reused contact; a new one (`isNew`) only holds default
 *  values, which give way. A template that is not linked is, while there is
 *  room for it. */
function planLines(
  lines: Lines,
  kind: RecordKind,
  payload: Payload,
  live: CustomFieldTemplate[],
  record: RecordCustomFields,
  isNew: boolean,
): PipelineWebhookCustomResultDTO[] {
  const liveById = new Map(live.map((template) => [template.id, template]));
  const linked = new Map(record.templates.map((item) => [item.id, item]));
  const joining = new Set<string>();
  return lines
    .filter(isPipelineWebhookCustomLine)
    .filter((line) => line.kind === kind)
    .map((line) => {
      const result = (
        outcome: PipelineWebhookCustomResultDTO["outcome"],
        value: CustomFieldValue | null = null,
      ) => ({ ...line, outcome, value });
      const template = liveById.get(line.templateId);
      if (!template || template.isArchived) return result("UNAVAILABLE");
      const own = linked.get(template.id);
      const field = own
        ? own.fields.find(({ id, isArchived }) => {
            return id === line.fieldId && !isArchived;
          })
        : template.fields.find(({ id }) => id === line.fieldId);
      if (!field) return result("UNAVAILABLE");
      const value = readWebhookCustomValue(
        field,
        webhookValueAt(payload, line.key),
      );
      if (value === null) return result("MISSING");
      if (value === undefined) return result("INVALID");
      // Also of a template taken out of the record: its answers were kept.
      if (!isNew && record.values.has(field.id)) return result("KEPT");
      if (own) return result("FILLED", value);
      if (
        !joining.has(template.id) &&
        linked.size + joining.size >= MAX_CUSTOM_TEMPLATES_PER_RECORD
      ) {
        return result("UNAVAILABLE");
      }
      joining.add(template.id);
      return result("FILLED", value);
    });
}

const templateIdsOf = (lines: Lines, kind: RecordKind): string[] => [
  ...new Set(
    lines
      .filter(isPipelineWebhookCustomLine)
      .filter((line) => line.kind === kind)
      .map(({ templateId }) => templateId),
  ),
];

/** The custom fields a submission fills in a contact or in a deal. Nothing
 *  here stops it: a value that does not fit, or a field that left since the
 *  webhook was saved, is skipped, and a required one may stay blank. */
@injectable()
export class PipelineWebhookCustomFields {
  constructor(
    @inject(DI_TOKENS.CustomFieldTemplatesRepository)
    private readonly templates: ICustomFieldTemplatesRepository,
    @inject(DI_TOKENS.RecordCustomFieldsRepository)
    private readonly records: IRecordCustomFieldsRepository,
  ) {}

  /** What `fill` would do; `record` is null for one that would be created. */
  async preview(
    accountId: string,
    kind: RecordKind,
    record: RecordRef | null,
    lines: Lines,
    payload: Payload,
  ): Promise<PipelineWebhookCustomResultDTO[]> {
    const ids = templateIdsOf(lines, kind);
    if (ids.length === 0) return [];
    if (record) {
      const [live, current] = await Promise.all([
        this.templates.findByIds(accountId, ids),
        this.records.find(record),
      ]);
      return planLines(lines, kind, payload, live, current ?? NOTHING, false);
    }
    // A new one starts with the templates that apply by themselves.
    const all = await this.templates.list(accountId);
    const byThemselves = all
      .filter((template) => {
        const { appliesToContacts, appliesToDeals } = template.toJSON();
        return (
          !template.isArchived &&
          (kind === "contact" ? appliesToContacts : appliesToDeals)
        );
      })
      .map((template) => ({
        id: template.id,
        name: template.name,
        description: template.description,
        isOutdated: false,
        fields: template.fields.map((field) => ({
          ...field,
          isArchived: false,
        })),
      }));
    return planLines(
      lines,
      kind,
      payload,
      all,
      { templates: byThemselves, values: new Map() },
      true,
    );
  }

  /** Links and answers; the keys that came with a value no field took. */
  async fill(
    record: RecordRef,
    isNew: boolean,
    lines: Lines,
    payload: Payload,
    origin: ChangeOrigin,
  ): Promise<string[]> {
    const ids = templateIdsOf(lines, record.kind);
    if (ids.length === 0) return [];
    const [live, current] = await Promise.all([
      this.templates.findByIds(record.accountId, ids),
      this.records.find(record),
    ]);
    const plan = planLines(
      lines,
      record.kind,
      payload,
      live,
      current ?? NOTHING,
      isNew,
    );
    const skipped = plan
      .filter(({ outcome }) => outcome !== "FILLED" && outcome !== "MISSING")
      .map(({ key }) => key);
    const linked = new Set(current?.templates.map(({ id }) => id));
    for (const templateId of ids) {
      const answers = plan.filter(
        (line) => line.templateId === templateId && line.outcome === "FILLED",
      );
      if (answers.length === 0) continue;
      const isStored = await this.store(
        record,
        linked.has(templateId) ? null : templateId,
        answers.map(({ fieldId, value }) => ({ fieldId, value })),
        origin,
      );
      if (!isStored) skipped.push(...answers.map(({ key }) => key));
    }
    return [...new Set(skipped)];
  }

  /** False when the template or the record changed since they were read. */
  private async store(
    record: RecordRef,
    toLink: string | null,
    answers: CustomValueWrite[],
    origin: ChangeOrigin,
  ): Promise<boolean> {
    try {
      if (toLink && !(await this.records.link(record, toLink, origin)))
        return false;
      return await this.records.saveValues(record, answers, origin);
    } catch (error) {
      if (error instanceof AppError && error.statusCode < 500) return false;
      throw error;
    }
  }
}
