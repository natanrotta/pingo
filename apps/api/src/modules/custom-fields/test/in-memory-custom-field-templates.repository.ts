import { randomUUID } from "node:crypto";
import {
  CustomFieldTemplate,
  type CustomFieldTemplateUsage,
} from "@modules/custom-fields/domain/entity/custom-field-template.entity";
import type {
  CustomFieldTemplateData,
  ICustomFieldTemplatesRepository,
} from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import {
  customFieldTypeLocked,
  customTemplateNameTaken,
} from "@modules/custom-fields/domain/value-object/custom-field-errors";
import type { FieldsPlan } from "@modules/custom-fields/domain/value-object/custom-field-plan";
import { makeTemplate, type TemplateSeed } from "./custom-field.factory";

/** In-memory templates for specs; `answers` says how many records answered
 *  each field. */
export class InMemoryCustomFieldTemplatesRepository implements ICustomFieldTemplatesRepository {
  readonly rows = new Map<
    string,
    { accountId: string; template: CustomFieldTemplate }
  >();
  readonly answers = new Map<string, number>();
  private clock = Date.parse("2026-12-24T12:00:00.000Z");

  seed(overrides: TemplateSeed = {}): CustomFieldTemplate {
    const accountId = overrides.accountId ?? "a";
    const template = makeTemplate({
      id: randomUUID(),
      updatedAt: new Date((this.clock += 1000)),
      ...overrides,
    });
    this.rows.set(template.id, { accountId, template });
    return template;
  }

  private of(accountId: string): CustomFieldTemplate[] {
    return [...this.rows.values()]
      .filter((row) => row.accountId === accountId)
      .map((row) => row.template);
  }

  async list(accountId: string): Promise<CustomFieldTemplate[]> {
    return this.of(accountId).sort((a, b) => a.name.localeCompare(b.name));
  }

  async findByIds(
    accountId: string,
    ids: string[],
  ): Promise<CustomFieldTemplate[]> {
    return this.of(accountId).filter(({ id }) => ids.includes(id));
  }

  async usage(): Promise<CustomFieldTemplateUsage> {
    return { answers: this.answers, contactCount: 2, dealCount: 1 };
  }

  private save(
    accountId: string,
    id: string,
    data: CustomFieldTemplateData,
    plan: FieldsPlan,
  ): CustomFieldTemplate {
    const isTaken = this.of(accountId).some(
      (other) =>
        other.id !== id && other.name.toLowerCase() === data.name.toLowerCase(),
    );
    if (isTaken) throw customTemplateNameTaken();
    const kept = new Set(plan.fields.map((field) => field.id));
    const gone = (this.rows.get(id)?.template.allFields ?? [])
      .filter((field) => !kept.has(field.id))
      .map((field) => ({ ...field, isDeleted: true }));
    return this.seed({
      id,
      accountId,
      ...data,
      fields: [
        ...plan.fields.map((field) => ({
          ...field,
          id: field.id ?? randomUUID(),
        })),
        ...gone,
      ],
    });
  }

  async create(
    accountId: string,
    data: CustomFieldTemplateData,
    plan: FieldsPlan,
  ): Promise<CustomFieldTemplate> {
    return this.save(accountId, randomUUID(), data, plan);
  }

  async update(
    accountId: string,
    id: string,
    _readAt: Date,
    data: CustomFieldTemplateData,
    plan: FieldsPlan,
  ): Promise<CustomFieldTemplate | null> {
    if ((await this.findByIds(accountId, [id])).length === 0) return null;
    const locked = plan.retyped.filter((field) => this.answers.get(field));
    if (locked.length > 0) throw customFieldTypeLocked(locked);
    return this.save(accountId, id, data, plan);
  }

  async delete(accountId: string, id: string): Promise<boolean> {
    if ((await this.findByIds(accountId, [id])).length === 0) return false;
    return this.rows.delete(id);
  }
}
