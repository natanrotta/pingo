import { isDeepStrictEqual } from "node:util";
import type {
  CustomFieldsChangeDTO,
  CustomFieldValue,
} from "@pingo/shared-types";
import type { NewAccountEvent } from "@modules/activity/domain/entity/account-event.entity";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import {
  type CustomFieldTemplate,
  versionFieldOf,
} from "@modules/custom-fields/domain/entity/custom-field-template.entity";
import type {
  IRecordCustomFieldsRepository,
  RecordCustomFields,
  RecordRef,
} from "@modules/custom-fields/domain/repository/record-custom-fields-repository.interface";
import {
  customFieldNotFound,
  customTemplateArchived,
  customTemplateNotFound,
} from "@modules/custom-fields/domain/value-object/custom-field-errors";
import type { CustomValueWrite } from "@modules/custom-fields/domain/value-object/custom-field-value";
import type { InMemoryCustomFieldTemplatesRepository } from "./in-memory-custom-field-templates.repository";

interface Link {
  /** The template as it was when it was linked. */
  template: CustomFieldTemplate;
  hidden: string[];
}

const changeOf = (
  { id, name }: CustomFieldTemplate,
  change: NonNullable<CustomFieldsChangeDTO["template"]>["change"],
): CustomFieldsChangeDTO => ({ template: { id, name, change } });

/** In-memory records for specs: `addRecord` makes one exist. */
export class InMemoryRecordCustomFieldsRepository implements IRecordCustomFieldsRepository {
  private readonly records = new Map<
    string,
    { links: Link[]; values: Map<string, CustomFieldValue> }
  >();

  /** What the account's log got. */
  readonly events: NewAccountEvent[] = [];

  constructor(
    private readonly templates: InMemoryCustomFieldTemplatesRepository,
  ) {}

  private key({ kind, accountId, id }: RecordRef): string {
    return `${kind}:${accountId}:${id}`;
  }

  private templateOf(id: string): CustomFieldTemplate {
    const row = this.templates.rows.get(id);
    if (!row) throw customTemplateNotFound();
    return row.template;
  }

  addRecord(
    record: RecordRef,
    links: string[] = [],
    values: Record<string, CustomFieldValue> = {},
  ): void {
    this.records.set(this.key(record), {
      links: links.map((id) => ({ template: this.templateOf(id), hidden: [] })),
      values: new Map(Object.entries(values)),
    });
  }

  async find(record: RecordRef): Promise<RecordCustomFields | null> {
    const row = this.records.get(this.key(record));
    if (!row) return null;
    return {
      templates: row.links.flatMap(({ template, hidden }) => {
        const now = this.templates.rows.get(template.id)?.template;
        if (!now || now.isArchived) return [];
        const own = new Set(template.fields.map(({ id }) => id));
        const others = now.allFields.filter(({ id }) => !own.has(id));
        return {
          id: template.id,
          name: template.name,
          description: template.description,
          isOutdated: template.version < now.version,
          fields: [
            ...template.fields.map((field) => ({
              ...versionFieldOf(field),
              isArchived: false,
            })),
            ...others.map((field) => ({
              ...versionFieldOf(field),
              isArchived: true,
            })),
          ].filter(({ id }) => !hidden.includes(id)),
        };
      }),
      values: row.values,
    };
  }

  private log(
    { kind, accountId, id }: RecordRef,
    origin: ChangeOrigin,
    payload: CustomFieldsChangeDTO,
  ): true {
    this.events.push({
      accountId,
      origin,
      payload,
      ...(kind === "contact"
        ? { type: "contact.updated", contactId: id }
        : { type: "deal.updated", dealId: id }),
    });
    return true;
  }

  async link(
    record: RecordRef,
    templateId: string,
    origin: ChangeOrigin,
  ): Promise<boolean> {
    const row = this.records.get(this.key(record));
    if (!row) return false;
    const template = this.templateOf(templateId);
    if (row.links.some((link) => link.template.id === templateId)) return true;
    row.links.push({ template, hidden: [] });
    return this.log(record, origin, changeOf(template, "linked"));
  }

  async unlink(
    record: RecordRef,
    templateId: string,
    origin: ChangeOrigin,
  ): Promise<boolean> {
    const row = this.records.get(this.key(record));
    if (!row) return false;
    if (this.templates.rows.get(templateId)?.template.isArchived)
      throw customTemplateArchived();
    const link = row.links.find(({ template }) => template.id === templateId);
    if (!link) return true;
    row.links = row.links.filter((other) => other !== link);
    return this.log(record, origin, changeOf(link.template, "unlinked"));
  }

  async upgrade(
    record: RecordRef,
    templateId: string,
    origin: ChangeOrigin,
  ): Promise<boolean> {
    const row = this.records.get(this.key(record));
    if (!row) return false;
    const link = row.links.find(({ template }) => template.id === templateId);
    if (!link) throw customTemplateNotFound();
    const template = this.templateOf(templateId);
    if (link.template.version === template.version) return true;
    link.template = template;
    return this.log(record, origin, changeOf(template, "upgraded"));
  }

  async hideField(
    record: RecordRef,
    templateId: string,
    fieldId: string,
    origin: ChangeOrigin,
  ): Promise<boolean> {
    const row = this.records.get(this.key(record));
    if (!row) return false;
    const link = row.links.find(({ template }) => template.id === templateId);
    if (!link) throw customTemplateNotFound();
    const template = this.templateOf(templateId);
    const field = template.allFields.find(({ id }) => id === fieldId);
    if (!field) throw customFieldNotFound();
    if (link.hidden.includes(fieldId)) return true;
    link.hidden.push(fieldId);
    return this.log(record, origin, {
      ...changeOf(template, "field_removed"),
      customFields: [{ id: field.id, label: field.label }],
    });
  }

  async saveValues(
    record: RecordRef,
    writes: CustomValueWrite[],
    origin: ChangeOrigin,
  ): Promise<boolean> {
    const row = this.records.get(this.key(record));
    if (!row) return false;
    const changed = writes.filter(
      ({ fieldId, value }) =>
        !isDeepStrictEqual(row.values.get(fieldId) ?? null, value),
    );
    for (const { fieldId, value } of changed) {
      if (value === null) row.values.delete(fieldId);
      else row.values.set(fieldId, value);
    }
    if (changed.length === 0) return true;
    const fields = row.links.flatMap(({ template }) => template.fields);
    return this.log(record, origin, {
      customFields: changed.map(({ fieldId }) => ({
        id: fieldId,
        label: fields.find(({ id }) => id === fieldId)?.label ?? "",
      })),
    });
  }
}
