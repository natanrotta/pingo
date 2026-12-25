import type { CustomFieldValue } from "@pingo/shared-types";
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
  /** `null` clears it. */
  value: CustomFieldValue | null;
}

const linkedTemplate = {
  template: { include: { fields: { orderBy: { position: "asc" } } } },
  linked_version: true,
} as const satisfies Prisma.contact_custom_templateInclude;

const IN_LINK_ORDER = [
  { created_at: "asc" },
  { template_id: "asc" },
] as const satisfies Prisma.contact_custom_templateOrderByWithRelationInput[];

/** An archived template keeps its links and answers, off every screen. */
const LINKED = {
  deleted_at: null,
  template: { deleted_at: null, archived_at: null },
} as const;

interface NewLink {
  template_id: string;
  version: number;
  created_at: Date;
}

interface LinkChange {
  deleted_at?: Date | null;
  created_at?: Date;
  version?: number;
  hidden_field_ids?: string[];
}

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
      createLinks: (rows: NewLink[]) =>
        tx.contact_custom_template.createMany({
          data: rows.map((row) => ({ ...row, account_id, contact_id })),
        }),
      setLink: (template_id: string, data: LinkChange) =>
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
    createLinks: (rows: NewLink[]) =>
      tx.deal_custom_template.createMany({
        data: rows.map((row) => ({ ...row, account_id, deal_id })),
      }),
    setLink: (template_id: string, data: LinkChange) =>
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

/** The answers, once each field is still one the record shows: its version may
 *  have moved since they were checked. The caller holds the record. Returns
 *  the label of each of its fields. */
export async function writeCustomValues(
  tx: Tx,
  record: CustomFieldRecord,
  values: CustomValue[],
): Promise<Map<string, string>> {
  if (values.length === 0) return new Map();
  const ids = values.map(({ fieldId }) => fieldId);
  const tables = customFieldTables(tx, record);
  const shown = new Map(
    (await tables.links()).flatMap(({ linked_version, hidden_field_ids }) =>
      (linked_version.fields as unknown as { id: string; label: string }[])
        .filter(({ id }) => !hidden_field_ids.includes(id))
        .map(({ id, label }) => [id, label] as const),
    ),
  );
  if (ids.some((id) => !shown.has(id))) throw templateChanged();
  await tables.clearValues(ids);
  await tables.createValues(
    values.flatMap(({ fieldId, value }) =>
      value === null ? [] : [{ field_id: fieldId, value }],
    ),
  );
  return shown;
}

/**
 * The custom fields of a record inserted in this transaction: exactly these
 * templates, in their last version, and answers, in place of the ones the triggers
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
  const live = await tx.$queryRaw<{ id: string; version: number }[]>`
    SELECT id, version FROM custom_field_template
    WHERE id = ANY(${fields.templateIds}::text[])
      AND account_id = ${record.accountId}
      AND deleted_at IS NULL AND archived_at IS NULL
    ORDER BY id
    FOR SHARE`;
  if (live.length !== fields.templateIds.length) throw templateChanged();
  const versions = new Map(live.map(({ id, version }) => [id, version]));
  const now = Date.now();
  await tables.createLinks(
    fields.templateIds.map((template_id, index) => ({
      template_id,
      version: versions.get(template_id)!,
      // They show in the order they were linked.
      created_at: new Date(now + index),
    })),
  );
  await writeCustomValues(tx, record, fields.values);
}
