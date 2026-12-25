import { randomUUID } from "node:crypto";
import {
  type CustomFieldTemplate,
  type CustomFieldTemplateUsage,
} from "@modules/custom-fields/domain/entity/custom-field-template.entity";
import type {
  CustomFieldTemplateData,
  ErasureTurn,
  ICustomFieldTemplatesRepository,
  RolloutTurn,
  TemplateSave,
} from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import { customTemplateNameTaken } from "@modules/custom-fields/domain/value-object/custom-field-errors";
import type { FieldsPlan } from "@modules/custom-fields/domain/value-object/custom-field-plan";
import { makeTemplate, type TemplateSeed } from "./custom-field.factory";

/** In-memory templates for specs; `answers` says how many records answered
 *  each field, `rollouts` which templates are on their way to the records that
 *  have an earlier version, and `erasures` which are deleted, not erased. */
export class InMemoryCustomFieldTemplatesRepository implements ICustomFieldTemplatesRepository {
  readonly rows = new Map<
    string,
    { accountId: string; template: CustomFieldTemplate }
  >();
  readonly answers = new Map<string, number>();
  readonly erasures = new Set<string>();
  readonly rollouts = new Set<string>();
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

  async usage(_: string, id: string): Promise<CustomFieldTemplateUsage> {
    return {
      answers: this.answers,
      contactCount: 2,
      dealCount: 1,
      outdatedCount: this.rollouts.has(id) ? 3 : 0,
      unlinkedCount: 0,
    };
  }

  private save(
    accountId: string,
    id: string,
    data: CustomFieldTemplateData,
    plan: FieldsPlan,
    version = 1,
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
      version,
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
    { data, plan, isNewVersion, isRollout }: TemplateSave,
  ): Promise<CustomFieldTemplate | null> {
    const [current] = await this.findByIds(accountId, [id]);
    if (!current) return null;
    if (isRollout) this.rollouts.add(id);
    const version = current.version + (isNewVersion ? 1 : 0);
    return this.save(accountId, id, data, plan, version);
  }

  async delete(accountId: string, id: string): Promise<boolean> {
    if ((await this.findByIds(accountId, [id])).length === 0) return false;
    this.erasures.add(id);
    return this.rows.delete(id);
  }

  async erasureTurn(
    _accountId: string,
    id: string,
    limit: number,
  ): Promise<ErasureTurn> {
    const erased = this.erasures.delete(id) ? limit : 0;
    return { erased, isPending: false };
  }

  async erasuresInternal(): Promise<{ accountId: string; id: string }[]> {
    return [...this.erasures].map((id) => ({ accountId: "a", id }));
  }

  async setArchived(
    accountId: string,
    id: string,
    isArchived: boolean,
  ): Promise<boolean> {
    const [current] = await this.findByIds(accountId, [id]);
    if (!current) return false;
    const { name, description, version, allFields } = current;
    this.seed({
      id,
      accountId,
      name,
      description,
      version,
      isArchived,
      fields: allFields,
    });
    return true;
  }

  async startRollout(accountId: string, id: string): Promise<boolean> {
    if ((await this.findByIds(accountId, [id])).length === 0) return false;
    this.rollouts.add(id);
    return true;
  }

  async rolloutTurn(
    _accountId: string,
    id: string,
    limit: number,
  ): Promise<RolloutTurn> {
    const moved = this.rollouts.delete(id) ? limit : 0;
    return { moved, isPending: false };
  }

  async failRollout(_accountId: string, id: string): Promise<void> {
    this.rollouts.delete(id);
  }

  async rolloutsInternal(): Promise<{ accountId: string; id: string }[]> {
    return [...this.rollouts].map((id) => ({ accountId: "a", id }));
  }
}
