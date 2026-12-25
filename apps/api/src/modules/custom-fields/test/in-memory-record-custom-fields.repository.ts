import type { CustomFieldValue } from "@pingo/shared-types";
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

/** In-memory records for specs: `addRecord` makes one exist. */
export class InMemoryRecordCustomFieldsRepository implements IRecordCustomFieldsRepository {
  private readonly records = new Map<
    string,
    { links: Link[]; values: Map<string, CustomFieldValue> }
  >();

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

  async link(record: RecordRef, templateId: string): Promise<boolean> {
    const row = this.records.get(this.key(record));
    if (!row) return false;
    const template = this.templateOf(templateId);
    if (!row.links.some((link) => link.template.id === templateId))
      row.links.push({ template, hidden: [] });
    return true;
  }

  async unlink(record: RecordRef, templateId: string): Promise<boolean> {
    const row = this.records.get(this.key(record));
    if (!row) return false;
    if (this.templates.rows.get(templateId)?.template.isArchived)
      throw customTemplateArchived();
    row.links = row.links.filter(({ template }) => template.id !== templateId);
    return true;
  }

  async upgrade(record: RecordRef, templateId: string): Promise<boolean> {
    const row = this.records.get(this.key(record));
    if (!row) return false;
    const link = row.links.find(({ template }) => template.id === templateId);
    if (!link) throw customTemplateNotFound();
    link.template = this.templateOf(templateId);
    return true;
  }

  async hideField(
    record: RecordRef,
    templateId: string,
    fieldId: string,
  ): Promise<boolean> {
    const row = this.records.get(this.key(record));
    if (!row) return false;
    const link = row.links.find(({ template }) => template.id === templateId);
    if (!link) throw customTemplateNotFound();
    const { allFields } = this.templateOf(templateId);
    if (!allFields.some(({ id }) => id === fieldId))
      throw customFieldNotFound();
    link.hidden.push(fieldId);
    return true;
  }

  async saveValues(
    record: RecordRef,
    writes: CustomValueWrite[],
  ): Promise<boolean> {
    const row = this.records.get(this.key(record));
    if (!row) return false;
    for (const { fieldId, value } of writes) {
      if (value === null) row.values.delete(fieldId);
      else row.values.set(fieldId, value);
    }
    return true;
  }
}
