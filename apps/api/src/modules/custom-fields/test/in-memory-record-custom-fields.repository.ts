import type { CustomFieldValue } from "@pingo/shared-types";
import type {
  IRecordCustomFieldsRepository,
  RecordCustomFields,
  RecordRef,
} from "@modules/custom-fields/domain/repository/record-custom-fields-repository.interface";
import { customTemplateNotFound } from "@modules/custom-fields/domain/value-object/custom-field-errors";
import type { CustomValueWrite } from "@modules/custom-fields/domain/value-object/custom-field-value";
import type { InMemoryCustomFieldTemplatesRepository } from "./in-memory-custom-field-templates.repository";

/** In-memory records for specs: `addRecord` makes one exist. */
export class InMemoryRecordCustomFieldsRepository implements IRecordCustomFieldsRepository {
  private readonly records = new Map<
    string,
    { links: string[]; values: Map<string, CustomFieldValue> }
  >();

  constructor(
    private readonly templates: InMemoryCustomFieldTemplatesRepository,
  ) {}

  private key({ kind, accountId, id }: RecordRef): string {
    return `${kind}:${accountId}:${id}`;
  }

  addRecord(
    record: RecordRef,
    links: string[] = [],
    values: Record<string, CustomFieldValue> = {},
  ): void {
    this.records.set(this.key(record), {
      links,
      values: new Map(Object.entries(values)),
    });
  }

  async find(record: RecordRef): Promise<RecordCustomFields | null> {
    const row = this.records.get(this.key(record));
    if (!row) return null;
    const found = await this.templates.findByIds(record.accountId, row.links);
    return {
      templates: row.links.flatMap(
        (id) => found.find((template) => template.id === id) ?? [],
      ),
      values: row.values,
    };
  }

  async link(record: RecordRef, templateId: string): Promise<boolean> {
    const row = this.records.get(this.key(record));
    if (!row) return false;
    const found = await this.templates.findByIds(record.accountId, [
      templateId,
    ]);
    if (found.length === 0) throw customTemplateNotFound();
    if (!row.links.includes(templateId)) row.links.push(templateId);
    return true;
  }

  async unlink(record: RecordRef, templateId: string): Promise<boolean> {
    const row = this.records.get(this.key(record));
    if (!row) return false;
    row.links = row.links.filter((id) => id !== templateId);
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
