import type { CustomFieldType, CustomFieldValue } from "@pingo/shared-types";
import type { Prisma } from "@generated/prisma/client";
import { ConflictError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

type Tx = Prisma.TransactionClient;

/** A record that has custom fields; its links and answers live in the tables
 *  of its kind. */
export interface CustomFieldRecord {
  kind: "contact" | "deal";
  accountId: string;
  id: string;
}

export interface CustomValue {
  fieldId: string;
  /** What the field was when the answer was checked. */
  type: CustomFieldType;
  /** `null` clears it. */
  value: CustomFieldValue | null;
}

const linkedTemplate = {
  template: { include: { fields: { orderBy: { position: "asc" } } } },
} as const satisfies Prisma.contact_custom_templateInclude;

const IN_LINK_ORDER = [
  { created_at: "asc" },
  { template_id: "asc" },
] as const satisfies Prisma.contact_custom_templateOrderByWithRelationInput[];

const LINKED = { deleted_at: null, template: { deleted_at: null } } as const;

/** The two pairs of tables behind one set of calls. */
export function customFieldTables(tx: Tx, record: CustomFieldRecord) {
  const { accountId: account_id, id } = record;
  if (record.kind === "contact") {
    const contact_id = id;
    return {
      /** Whether the record exists. A write holds it, so it is not deleted
       *  (or merged) meanwhile, and its limit of templates holds. */
      exists: async () =>
        (await tx.contact.count({
          where: { id, account_id, deleted_at: null },
        })) > 0,
      lock: async () =>
        (
          await tx.$queryRaw<unknown[]>`
            SELECT 1 FROM contact
            WHERE id = ${id} AND account_id = ${account_id}
              AND deleted_at IS NULL
            FOR NO KEY UPDATE`
        ).length > 0,
      links: () =>
        tx.contact_custom_template.findMany({
          where: { contact_id, account_id, ...LINKED },
          include: linkedTemplate,
          orderBy: [...IN_LINK_ORDER],
        }),
      linkOf: (template_id: string) =>
        tx.contact_custom_template.findFirst({
          where: { contact_id, account_id, template_id },
        }),
      createLinks: (rows: { template_id: string; created_at: Date }[]) =>
        tx.contact_custom_template.createMany({
          data: rows.map((row) => ({ ...row, account_id, contact_id })),
        }),
      setLink: (
        template_id: string,
        data: { deleted_at: Date | null; created_at?: Date },
      ) =>
        tx.contact_custom_template.updateMany({
          where: { contact_id, account_id, template_id },
          data,
        }),
      clearLinks: () =>
        tx.contact_custom_template.deleteMany({
          where: { contact_id, account_id },
        }),
      values: () =>
        tx.contact_custom_value.findMany({ where: { contact_id, account_id } }),
      clearValues: (field_ids?: string[]) =>
        tx.contact_custom_value.deleteMany({
          where: {
            contact_id,
            account_id,
            ...(field_ids && { field_id: { in: field_ids } }),
          },
        }),
      createValues: (
        rows: { field_id: string; value: Prisma.InputJsonValue }[],
      ) =>
        tx.contact_custom_value.createMany({
          data: rows.map((row) => ({ ...row, account_id, contact_id })),
          skipDuplicates: true,
        }),
    };
  }
  const deal_id = id;
  return {
    exists: async () =>
      (await tx.deal.count({ where: { id, account_id } })) > 0,
    lock: async () =>
      (
        await tx.$queryRaw<unknown[]>`
          SELECT 1 FROM deal
          WHERE id = ${id} AND account_id = ${account_id}
          FOR NO KEY UPDATE`
      ).length > 0,
    links: () =>
      tx.deal_custom_template.findMany({
        where: { deal_id, account_id, ...LINKED },
        include: linkedTemplate,
        orderBy: [...IN_LINK_ORDER],
      }),
    linkOf: (template_id: string) =>
      tx.deal_custom_template.findFirst({
        where: { deal_id, account_id, template_id },
      }),
    createLinks: (rows: { template_id: string; created_at: Date }[]) =>
      tx.deal_custom_template.createMany({
        data: rows.map((row) => ({ ...row, account_id, deal_id })),
      }),
    setLink: (
      template_id: string,
      data: { deleted_at: Date | null; created_at?: Date },
    ) =>
      tx.deal_custom_template.updateMany({
        where: { deal_id, account_id, template_id },
        data,
      }),
    clearLinks: () =>
      tx.deal_custom_template.deleteMany({ where: { deal_id, account_id } }),
    values: () =>
      tx.deal_custom_value.findMany({ where: { deal_id, account_id } }),
    clearValues: (field_ids?: string[]) =>
      tx.deal_custom_value.deleteMany({
        where: {
          deal_id,
          account_id,
          ...(field_ids && { field_id: { in: field_ids } }),
        },
      }),
    createValues: (
      rows: { field_id: string; value: Prisma.InputJsonValue }[],
    ) =>
      tx.deal_custom_value.createMany({
        data: rows.map((row) => ({ ...row, account_id, deal_id })),
        skipDuplicates: true,
      }),
  };
}

const templateChanged = () =>
  new ConflictError(
    "The template changed since it was read",
    undefined,
    ErrorCodes.CUSTOM_FIELD_TEMPLATE_CHANGED,
  );

/** The answers, once each field is still what it was when they were checked: a
 *  save of the template holds its fields while it looks for answers. */
export async function writeCustomValues(
  tx: Tx,
  record: CustomFieldRecord,
  values: CustomValue[],
): Promise<void> {
  if (values.length === 0) return;
  const ids = values.map(({ fieldId }) => fieldId);
  const live = await tx.$queryRaw<{ id: string; type: CustomFieldType }[]>`
    SELECT id, type FROM custom_field
    WHERE id = ANY(${ids}::text[]) AND account_id = ${record.accountId}
      AND deleted_at IS NULL
    ORDER BY id
    FOR SHARE`;
  const types = new Map(live.map(({ id, type }) => [id, type]));
  if (values.some(({ fieldId, type }) => types.get(fieldId) !== type))
    throw templateChanged();
  const tables = customFieldTables(tx, record);
  await tables.clearValues(ids);
  await tables.createValues(
    values.flatMap(({ fieldId, value }) =>
      value === null ? [] : [{ field_id: fieldId, value }],
    ),
  );
}

/**
 * The custom fields of a record inserted in this transaction: exactly these
 * templates and answers, in place of the ones the triggers
 * `contact_custom_defaults` and `deal_custom_defaults` gave it.
 */
export async function replaceCustomFields(
  tx: Tx,
  record: CustomFieldRecord,
  fields: { templateIds: string[]; values: CustomValue[] },
): Promise<void> {
  const tables = customFieldTables(tx, record);
  await tables.clearValues();
  await tables.clearLinks();
  if (fields.templateIds.length === 0) return;
  const live = await tx.$queryRaw<unknown[]>`
    SELECT 1 FROM custom_field_template
    WHERE id = ANY(${fields.templateIds}::text[])
      AND account_id = ${record.accountId} AND deleted_at IS NULL
    ORDER BY id
    FOR SHARE`;
  if (live.length !== fields.templateIds.length) throw templateChanged();
  const now = Date.now();
  await tables.createLinks(
    fields.templateIds.map((template_id, index) => ({
      template_id,
      // They show in the order they were linked.
      created_at: new Date(now + index),
    })),
  );
  await writeCustomValues(tx, record, fields.values);
}
