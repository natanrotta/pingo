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
  versionFieldOf,
} from "@modules/custom-fields/domain/entity/custom-field-template.entity";
import type {
  CustomFieldTemplateData,
  ErasureTurn,
  ICustomFieldTemplatesRepository,
  RolloutTurn,
  TemplateSave,
} from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import {
  customRecordLimit,
  customTemplateArchived,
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

type CustomFieldTemplateRow = Prisma.custom_field_templateGetPayload<{
  include: typeof include;
}>;

const toTemplate = (row: CustomFieldTemplateRow): CustomFieldTemplate =>
  new CustomFieldTemplate({
    id: row.id,
    accountId: row.account_id,
    name: row.name,
    description: row.description,
    appliesToContacts: row.applies_to_contacts,
    appliesToDeals: row.applies_to_deals,
    isArchived: row.archived_at !== null,
    version: row.version,
    rollout:
      row.rollout_version === null
        ? null
        : row.rollout_failed
          ? "FAILED"
          : "RUNNING",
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

/** What the template is now, kept for the records linked from here on. */
const keepVersion = (
  tx: Prisma.TransactionClient,
  accountId: string,
  { id, name, description, version, fields }: CustomFieldTemplate,
) =>
  tx.custom_field_template_version.create({
    data: {
      account_id: accountId,
      template_id: id,
      number: version,
      name,
      description,
      fields: fields.map(versionFieldOf) as unknown as Prisma.InputJsonValue,
    },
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
    const ever = { account_id: accountId, template_id: id };
    const linked = { ...ever, deleted_at: null };
    const unlinked = { ...ever, deleted_at: { not: null } };
    const answered = {
      by: ["field_id"] as ["field_id"],
      where: { account_id: accountId, field: { template_id: id } },
      _count: { _all: true } as const,
    };
    try {
      const template = await prisma.custom_field_template.findFirst({
        where: { id, account_id: accountId },
        select: { version: true },
      });
      const outdated = { ...linked, version: { lt: template?.version ?? 0 } };
      const [
        contactCount,
        dealCount,
        oldContacts,
        oldDeals,
        unlinkedContacts,
        unlinkedDeals,
        contacts,
        deals,
      ] = await Promise.all([
        prisma.contact_custom_template.count({ where: linked }),
        prisma.deal_custom_template.count({ where: linked }),
        prisma.contact_custom_template.count({ where: outdated }),
        prisma.deal_custom_template.count({ where: outdated }),
        prisma.contact_custom_template.count({ where: unlinked }),
        prisma.deal_custom_template.count({ where: unlinked }),
        prisma.contact_custom_value.groupBy(answered),
        prisma.deal_custom_value.groupBy(answered),
      ]);
      const answers = new Map<string, number>();
      for (const { field_id, _count } of [...contacts, ...deals])
        answers.set(field_id, (answers.get(field_id) ?? 0) + _count._all);
      return {
        answers,
        contactCount,
        dealCount,
        outdatedCount: oldContacts + oldDeals,
        unlinkedCount: unlinkedContacts + unlinkedDeals,
      };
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
        const template = toTemplate(row);
        await keepVersion(tx, accountId, template);
        return template;
      });
    } catch (error) {
      throw mapWriteError(error);
    }
  }

  async update(
    accountId: string,
    id: string,
    readAt: Date,
    { data, plan, isNewVersion, isRollout }: TemplateSave,
  ): Promise<CustomFieldTemplate | null> {
    try {
      return await inTransaction(async (tx) => {
        await this.checkLimits(tx, accountId, data, id);
        const [current] = await tx.$queryRaw<
          { updated_at: Date; version: number; is_archived: boolean }[]
        >`
          SELECT updated_at, version, archived_at IS NOT NULL AS is_archived
          FROM custom_field_template
          WHERE id = ${id} AND account_id = ${accountId}
            AND deleted_at IS NULL
          FOR NO KEY UPDATE`;
        if (!current) return null;
        if (current.updated_at.getTime() !== readAt.getTime())
          throw customTemplateChanged();
        if (current.is_archived) throw customTemplateArchived();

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
        const version = current.version + (isNewVersion ? 1 : 0);
        const row = await tx.custom_field_template.update({
          where: { id_account_id: { id, account_id: accountId } },
          data: {
            ...templateColumns(data),
            version,
            ...(isRollout && {
              rollout_version: version,
              rollout_failed: false,
            }),
          },
          include,
        });
        const template = toTemplate(row);
        if (isNewVersion) await keepVersion(tx, accountId, template);
        return template;
      });
    } catch (error) {
      throw mapWriteError(error);
    }
  }

  // Who links it holds it: after this, no link of it is on its way.
  async delete(accountId: string, id: string): Promise<boolean> {
    try {
      const { count } = await prisma.custom_field_template.updateMany({
        where: { id, account_id: accountId, deleted_at: null },
        data: {
          deleted_at: new Date(),
          applies_to_contacts: false,
          applies_to_deals: false,
          rollout_version: null,
        },
      });
      return count > 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  // A row somebody else is writing is left for the next turn, as in a rollout.
  async erasureTurn(
    accountId: string,
    id: string,
    limit: number,
  ): Promise<ErasureTurn> {
    try {
      const where = { id, account_id: accountId, deleted_at: { not: null } };
      if (!(await prisma.custom_field_template.findFirst({ where })))
        return { erased: 0, isPending: false };
      const erased = [
        await prisma.$executeRaw`
          WITH turn AS MATERIALIZED (
            SELECT answer.contact_id, answer.field_id
            FROM contact_custom_value answer
            JOIN custom_field field ON field.id = answer.field_id
            WHERE field.template_id = ${id} AND answer.account_id = ${accountId}
            LIMIT ${limit} FOR UPDATE OF answer SKIP LOCKED
          )
          DELETE FROM contact_custom_value answer USING turn
          WHERE answer.contact_id = turn.contact_id
            AND answer.field_id = turn.field_id`,
        await prisma.$executeRaw`
          WITH turn AS MATERIALIZED (
            SELECT answer.deal_id, answer.field_id
            FROM deal_custom_value answer
            JOIN custom_field field ON field.id = answer.field_id
            WHERE field.template_id = ${id} AND answer.account_id = ${accountId}
            LIMIT ${limit} FOR UPDATE OF answer SKIP LOCKED
          )
          DELETE FROM deal_custom_value answer USING turn
          WHERE answer.deal_id = turn.deal_id
            AND answer.field_id = turn.field_id`,
        await prisma.$executeRaw`
          WITH turn AS MATERIALIZED (
            SELECT contact_id FROM contact_custom_template
            WHERE template_id = ${id} AND account_id = ${accountId}
            LIMIT ${limit} FOR UPDATE SKIP LOCKED
          )
          DELETE FROM contact_custom_template link USING turn
          WHERE link.contact_id = turn.contact_id AND link.template_id = ${id}`,
        await prisma.$executeRaw`
          WITH turn AS MATERIALIZED (
            SELECT deal_id FROM deal_custom_template
            WHERE template_id = ${id} AND account_id = ${accountId}
            LIMIT ${limit} FOR UPDATE SKIP LOCKED
          )
          DELETE FROM deal_custom_template link USING turn
          WHERE link.deal_id = turn.deal_id AND link.template_id = ${id}`,
      ].reduce((sum, count) => sum + count, 0);
      const { count } = await prisma.custom_field_template.deleteMany({
        where: {
          ...where,
          contacts: { none: {} },
          deals: { none: {} },
          fields: {
            none: {
              OR: [
                { contact_values: { some: {} } },
                { deal_values: { some: {} } },
              ],
            },
          },
        },
      });
      return { erased, isPending: count === 0 };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async erasuresInternal(): Promise<{ accountId: string; id: string }[]> {
    try {
      const rows = await prisma.custom_field_template.findMany({
        where: { deleted_at: { not: null } },
        select: { id: true, account_id: true },
      });
      return rows.map(({ id, account_id }) => ({ id, accountId: account_id }));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async setArchived(
    accountId: string,
    id: string,
    isArchived: boolean,
  ): Promise<boolean> {
    try {
      return await inTransaction(async (tx) => {
        if (!isArchived)
          this.checkCount(await this.othersInUse(tx, accountId, id));
        const { count } = await tx.custom_field_template.updateMany({
          where: { id, account_id: accountId, deleted_at: null },
          data: isArchived
            ? {
                archived_at: new Date(),
                applies_to_contacts: false,
                applies_to_deals: false,
              }
            : { archived_at: null },
        });
        return count > 0;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  // The rollout is written in SQL so `updated_at`, which a save is checked
  // against, stays. One that failed is of the version it was asked for: a later
  // one may have been saved for new links only.
  async startRollout(accountId: string, id: string): Promise<boolean> {
    try {
      const count = await prisma.$executeRaw`
        UPDATE custom_field_template
        SET rollout_version =
              CASE WHEN rollout_failed THEN rollout_version ELSE version END,
            rollout_failed = false
        WHERE id = ${id} AND account_id = ${accountId}
          AND deleted_at IS NULL`;
      return count > 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async rolloutTurn(
    accountId: string,
    id: string,
    limit: number,
  ): Promise<RolloutTurn> {
    try {
      const [template] = await prisma.$queryRaw<{ target: number }[]>`
        SELECT rollout_version AS target FROM custom_field_template
        WHERE id = ${id} AND account_id = ${accountId}
          AND rollout_version IS NOT NULL AND NOT rollout_failed`;
      if (!template) return { moved: 0, isPending: false };
      const { target } = template;
      // A link somebody else is writing is left for the next turn: waiting
      // for it could hold two of them against each other. MATERIALIZED: the
      // turn is picked once, or a join could pick more than its limit.
      const contacts = await prisma.$executeRaw`
        WITH turn AS MATERIALIZED (
          SELECT contact_id FROM contact_custom_template
          WHERE template_id = ${id} AND account_id = ${accountId}
            AND version < ${target} AND deleted_at IS NULL
          LIMIT ${limit} FOR UPDATE SKIP LOCKED
        )
        UPDATE contact_custom_template link SET version = ${target}
        FROM turn
        WHERE link.contact_id = turn.contact_id AND link.template_id = ${id}`;
      const deals = await prisma.$executeRaw`
        WITH turn AS MATERIALIZED (
          SELECT deal_id FROM deal_custom_template
          WHERE template_id = ${id} AND account_id = ${accountId}
            AND version < ${target} AND deleted_at IS NULL
          LIMIT ${limit} FOR UPDATE SKIP LOCKED
        )
        UPDATE deal_custom_template link SET version = ${target}
        FROM turn
        WHERE link.deal_id = turn.deal_id AND link.template_id = ${id}`;
      const ended = await prisma.$executeRaw`
        UPDATE custom_field_template SET rollout_version = NULL
        WHERE id = ${id} AND account_id = ${accountId}
          AND rollout_version = ${target}
          AND NOT EXISTS (
            SELECT 1 FROM contact_custom_template
            WHERE template_id = ${id} AND version < ${target}
              AND deleted_at IS NULL)
          AND NOT EXISTS (
            SELECT 1 FROM deal_custom_template
            WHERE template_id = ${id} AND version < ${target}
              AND deleted_at IS NULL)`;
      return { moved: contacts + deals, isPending: ended === 0 };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async failRollout(accountId: string, id: string): Promise<void> {
    try {
      await prisma.$executeRaw`
        UPDATE custom_field_template SET rollout_failed = true
        WHERE id = ${id} AND account_id = ${accountId}
          AND rollout_version IS NOT NULL`;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async rolloutsInternal(): Promise<{ accountId: string; id: string }[]> {
    try {
      const rows = await prisma.custom_field_template.findMany({
        where: { rollout_version: { not: null }, rollout_failed: false },
        select: { id: true, account_id: true },
      });
      return rows.map(({ id, account_id }) => ({ id, accountId: account_id }));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  /** What takes the slots of the account: an archived one takes none. Holds the
   *  account: two saves never pass a limit together. */
  private async othersInUse(
    tx: Prisma.TransactionClient,
    accountId: string,
    id?: string,
  ) {
    await tx.$queryRaw`
      SELECT 1 FROM account WHERE id = ${accountId} FOR NO KEY UPDATE`;
    return tx.custom_field_template.findMany({
      where: {
        account_id: accountId,
        deleted_at: null,
        archived_at: null,
        ...(id && { id: { not: id } }),
      },
      select: { applies_to_contacts: true, applies_to_deals: true },
    });
  }

  private checkCount(others: unknown[]): void {
    if (others.length >= MAX_CUSTOM_TEMPLATES_PER_ACCOUNT)
      throw customTemplateLimit(MAX_CUSTOM_TEMPLATES_PER_ACCOUNT);
  }

  private async checkLimits(
    tx: Prisma.TransactionClient,
    accountId: string,
    data: CustomFieldTemplateData,
    id?: string,
  ): Promise<void> {
    const others = await this.othersInUse(tx, accountId, id);
    if (!id) this.checkCount(others);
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
}
