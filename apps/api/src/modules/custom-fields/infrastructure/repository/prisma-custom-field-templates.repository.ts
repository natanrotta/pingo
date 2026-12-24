import { injectable } from "tsyringe";
import {
  type CustomFieldOptionDTO,
  type CustomFieldValue,
  MAX_CUSTOM_TEMPLATES_PER_ACCOUNT,
  MAX_CUSTOM_TEMPLATES_PER_RECORD,
} from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { inTransaction } from "@core/database/transaction";
import { Prisma } from "@generated/prisma/client";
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
  customRecordLimit,
  customTemplateChanged,
  customTemplateLimit,
  customTemplateNameTaken,
} from "@modules/custom-fields/domain/value-object/custom-field-errors";
import type {
  FieldsPlan,
  PlannedField,
} from "@modules/custom-fields/domain/value-object/custom-field-plan";

const include = {
  fields: { orderBy: { position: "asc" } },
} as const satisfies Prisma.custom_field_templateInclude;

export type CustomFieldTemplateRow = Prisma.custom_field_templateGetPayload<{
  include: typeof include;
}>;

export const toTemplate = (row: CustomFieldTemplateRow): CustomFieldTemplate =>
  new CustomFieldTemplate({
    id: row.id,
    accountId: row.account_id,
    name: row.name,
    description: row.description,
    appliesToContacts: row.applies_to_contacts,
    appliesToDeals: row.applies_to_deals,
    fields: row.fields.map((field) => ({
      id: field.id,
      label: field.label,
      type: field.type,
      options: field.options as unknown as CustomFieldOptionDTO[],
      isRequired: field.is_required,
      defaultValue: field.default_value as CustomFieldValue | null,
      isDeleted: field.deleted_at !== null,
    })),
    updatedAt: row.updated_at,
  });

const templateColumns = (data: CustomFieldTemplateData) => ({
  name: data.name,
  description: data.description,
  applies_to_contacts: data.appliesToContacts,
  applies_to_deals: data.appliesToDeals,
});

const fieldColumns = (field: PlannedField, position: number) => ({
  label: field.label,
  type: field.type,
  options: field.options as unknown as Prisma.InputJsonValue,
  is_required: field.isRequired,
  default_value: field.defaultValue ?? Prisma.DbNull,
  position,
});

/** `custom_field_template_name_key` is the only unique a write can break. */
const mapWriteError = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === "P2002"
    ? customTemplateNameTaken()
    : mapPrismaError(error);

@injectable()
export class PrismaCustomFieldTemplatesRepository implements ICustomFieldTemplatesRepository {
  async list(accountId: string): Promise<CustomFieldTemplate[]> {
    try {
      const rows = await prisma.custom_field_template.findMany({
        where: { account_id: accountId, deleted_at: null },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        include,
      });
      return rows.map(toTemplate);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findByIds(
    accountId: string,
    ids: string[],
  ): Promise<CustomFieldTemplate[]> {
    if (ids.length === 0) return [];
    try {
      const rows = await prisma.custom_field_template.findMany({
        where: { id: { in: ids }, account_id: accountId, deleted_at: null },
        include,
      });
      return rows.map(toTemplate);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async usage(
    accountId: string,
    id: string,
  ): Promise<CustomFieldTemplateUsage> {
    const linked = { account_id: accountId, template_id: id, deleted_at: null };
    const answered = {
      by: ["field_id"] as ["field_id"],
      where: { account_id: accountId, field: { template_id: id } },
      _count: { _all: true } as const,
    };
    try {
      const [contactCount, dealCount, contacts, deals] = await Promise.all([
        prisma.contact_custom_template.count({ where: linked }),
        prisma.deal_custom_template.count({ where: linked }),
        prisma.contact_custom_value.groupBy(answered),
        prisma.deal_custom_value.groupBy(answered),
      ]);
      const answers = new Map<string, number>();
      for (const { field_id, _count } of [...contacts, ...deals])
        answers.set(field_id, (answers.get(field_id) ?? 0) + _count._all);
      return { answers, contactCount, dealCount };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async create(
    accountId: string,
    data: CustomFieldTemplateData,
    plan: FieldsPlan,
  ): Promise<CustomFieldTemplate> {
    try {
      return await inTransaction(async (tx) => {
        await this.checkLimits(tx, accountId, data);
        const row = await tx.custom_field_template.create({
          data: {
            account_id: accountId,
            ...templateColumns(data),
            // `account_id` of each row comes from the template's composite key.
            fields: { create: plan.fields.map(fieldColumns) },
          },
          include,
        });
        return toTemplate(row);
      });
    } catch (error) {
      throw mapWriteError(error);
    }
  }

  async update(
    accountId: string,
    id: string,
    readAt: Date,
    data: CustomFieldTemplateData,
    plan: FieldsPlan,
  ): Promise<CustomFieldTemplate | null> {
    try {
      return await inTransaction(async (tx) => {
        await this.checkLimits(tx, accountId, data, id);
        const [current] = await tx.$queryRaw<{ updated_at: Date }[]>`
          SELECT updated_at FROM custom_field_template
          WHERE id = ${id} AND account_id = ${accountId}
            AND deleted_at IS NULL
          FOR NO KEY UPDATE`;
        if (!current) return null;
        if (current.updated_at.getTime() !== readAt.getTime())
          throw customTemplateChanged();
        // Held before the answers are looked for: `writeCustomValues` waits.
        await tx.$queryRaw`
          SELECT 1 FROM custom_field
          WHERE template_id = ${id} AND account_id = ${accountId}
          ORDER BY id FOR NO KEY UPDATE`;
        await this.checkRetyped(tx, accountId, plan.retyped);

        const kept = plan.fields.flatMap((field) =>
          field.id === undefined ? [] : [field.id],
        );
        await tx.custom_field.updateMany({
          where: {
            template_id: id,
            account_id: accountId,
            deleted_at: null,
            id: { notIn: kept },
          },
          data: { deleted_at: new Date() },
        });
        for (const [position, field] of plan.fields.entries()) {
          const columns = fieldColumns(field, position);
          if (field.id === undefined)
            await tx.custom_field.create({
              data: { ...columns, account_id: accountId, template_id: id },
            });
          else
            await tx.custom_field.update({
              where: { id_account_id: { id: field.id, account_id: accountId } },
              data: columns,
            });
        }
        const row = await tx.custom_field_template.update({
          where: { id_account_id: { id, account_id: accountId } },
          data: templateColumns(data),
          include,
        });
        return toTemplate(row);
      });
    } catch (error) {
      throw mapWriteError(error);
    }
  }

  async delete(accountId: string, id: string): Promise<boolean> {
    try {
      const { count } = await prisma.custom_field_template.updateMany({
        where: { id, account_id: accountId, deleted_at: null },
        data: { deleted_at: new Date() },
      });
      return count > 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  /** Holds the account: two saves never pass a limit together. */
  private async checkLimits(
    tx: Prisma.TransactionClient,
    accountId: string,
    data: CustomFieldTemplateData,
    id?: string,
  ): Promise<void> {
    await tx.$queryRaw`
      SELECT 1 FROM account WHERE id = ${accountId} FOR NO KEY UPDATE`;
    const others = await tx.custom_field_template.findMany({
      where: {
        account_id: accountId,
        deleted_at: null,
        ...(id && { id: { not: id } }),
      },
      select: { applies_to_contacts: true, applies_to_deals: true },
    });
    if (!id && others.length >= MAX_CUSTOM_TEMPLATES_PER_ACCOUNT)
      throw customTemplateLimit(MAX_CUSTOM_TEMPLATES_PER_ACCOUNT);
    const isFull = (
      applies: boolean,
      key: "applies_to_contacts" | "applies_to_deals",
    ) =>
      applies &&
      others.filter((other) => other[key]).length >=
        MAX_CUSTOM_TEMPLATES_PER_RECORD;
    if (
      isFull(data.appliesToContacts, "applies_to_contacts") ||
      isFull(data.appliesToDeals, "applies_to_deals")
    )
      throw customRecordLimit(MAX_CUSTOM_TEMPLATES_PER_RECORD);
  }

  private async checkRetyped(
    tx: Prisma.TransactionClient,
    accountId: string,
    fieldIds: string[],
  ): Promise<void> {
    if (fieldIds.length === 0) return;
    const answered = {
      where: { account_id: accountId, field_id: { in: fieldIds } },
      select: { field_id: true },
      distinct: ["field_id"] as ["field_id"],
    };
    const contacts = await tx.contact_custom_value.findMany(answered);
    const deals = await tx.deal_custom_value.findMany(answered);
    const locked = new Set([...contacts, ...deals].map((row) => row.field_id));
    if (locked.size > 0) throw customFieldTypeLocked([...locked]);
  }
}
