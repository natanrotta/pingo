import { isDeepStrictEqual } from "node:util";
import { injectable } from "tsyringe";
import {
  type CustomFieldOptionDTO,
  type CustomFieldsChangeDTO,
  type CustomFieldValue,
  MAX_CUSTOM_TEMPLATES_PER_RECORD,
} from "@pingo/shared-types";
import {
  appendAccountEvents,
  eventSubjectOf,
} from "@core/database/append-account-event";
import {
  customFieldTables,
  writeCustomValues,
} from "@core/database/custom-field-tables";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { inTransaction } from "@core/database/transaction";
import type { Prisma } from "@generated/prisma/client";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type {
  IRecordCustomFieldsRepository,
  RecordCustomFields,
  RecordRef,
  RecordTemplate,
} from "@modules/custom-fields/domain/repository/record-custom-fields-repository.interface";
import type { VersionField } from "@modules/custom-fields/domain/entity/custom-field-template.entity";
import {
  customFieldNotFound,
  customRecordLimit,
  customTemplateArchived,
  customTemplateNotFound,
} from "@modules/custom-fields/domain/value-object/custom-field-errors";
import type { CustomValueWrite } from "@modules/custom-fields/domain/value-object/custom-field-value";

type LinkRow = Awaited<
  ReturnType<ReturnType<typeof customFieldTables>["links"]>
>[number];

/** The version the record has, then the template's other fields: one of those
 *  shows where it was answered. */
const toRecordTemplate = ({
  template,
  linked_version,
  hidden_field_ids,
}: LinkRow): RecordTemplate => {
  const own = linked_version.fields as unknown as VersionField[];
  const ownIds = new Set(own.map(({ id }) => id));
  const fields = [
    ...own.map((field) => ({ ...field, isArchived: false })),
    ...template.fields
      .filter(({ id }) => !ownIds.has(id))
      .map((field) => ({
        id: field.id,
        label: field.label,
        type: field.type,
        options: field.options as unknown as CustomFieldOptionDTO[],
        isRequired: field.is_required,
        isArchived: true,
      })),
  ];
  return {
    id: template.id,
    name: linked_version.name,
    description: linked_version.description,
    isOutdated: linked_version.number < template.version,
    fields: fields.filter(({ id }) => !hidden_field_ids.includes(id)),
  };
};

@injectable()
export class PrismaRecordCustomFieldsRepository implements IRecordCustomFieldsRepository {
  async find(record: RecordRef): Promise<RecordCustomFields | null> {
    const tables = customFieldTables(prisma, record);
    try {
      const [exists, links, values] = await Promise.all([
        tables.exists(),
        tables.links(),
        tables.values(),
      ]);
      if (!exists) return null;
      return {
        templates: links.map(toRecordTemplate),
        values: new Map(
          values.map((row) => [row.field_id, row.value as CustomFieldValue]),
        ),
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  link(
    record: RecordRef,
    templateId: string,
    origin: ChangeOrigin,
  ): Promise<boolean> {
    return this.write(record, origin, async (tx) => {
      const tables = customFieldTables(tx, record);
      await this.holdTemplate(tx, record, templateId);
      const template = await tx.custom_field_template.findFirst({
        where: {
          id: templateId,
          account_id: record.accountId,
          deleted_at: null,
        },
        include: { fields: { where: { deleted_at: null } } },
      });
      if (!template) throw customTemplateNotFound();
      if (template.archived_at) throw customTemplateArchived();
      const before = await tables.linkOf(templateId);
      if (before && !before.deleted_at) return null;
      if ((await tables.links()).length >= MAX_CUSTOM_TEMPLATES_PER_RECORD)
        throw customRecordLimit(MAX_CUSTOM_TEMPLATES_PER_RECORD);
      const linked: CustomFieldsChangeDTO = {
        template: { id: template.id, name: template.name, change: "linked" },
      };
      const link = { version: template.version, created_at: new Date() };
      if (before) {
        await tables.setLink(templateId, {
          ...link,
          deleted_at: null,
          hidden_field_ids: [],
        });
        return linked;
      }
      await tables.createLinks([{ ...link, template_id: templateId }]);
      await tables.createValues(
        template.fields.flatMap(({ id, default_value }) =>
          default_value === null
            ? []
            : [
                {
                  field_id: id,
                  value: default_value as Prisma.InputJsonValue,
                },
              ],
        ),
      );
      return linked;
    });
  }

  unlink(
    record: RecordRef,
    templateId: string,
    origin: ChangeOrigin,
  ): Promise<boolean> {
    return this.write(record, origin, async (tx) => {
      await this.holdTemplate(tx, record, templateId);
      const template = await tx.custom_field_template.findFirst({
        where: {
          id: templateId,
          account_id: record.accountId,
          deleted_at: null,
        },
        select: { id: true, name: true, archived_at: true },
      });
      if (template?.archived_at) throw customTemplateArchived();
      const tables = customFieldTables(tx, record);
      const link = await tables.linkOf(templateId);
      if (!link || link.deleted_at) return null;
      await tables.setLink(templateId, { deleted_at: new Date() });
      return (
        template && {
          template: {
            id: template.id,
            name: template.name,
            change: "unlinked",
          },
        }
      );
    });
  }

  upgrade(
    record: RecordRef,
    templateId: string,
    origin: ChangeOrigin,
  ): Promise<boolean> {
    return this.write(record, origin, async (tx) => {
      await this.holdTemplate(tx, record, templateId);
      const { template, version } = await this.linkOf(tx, record, templateId);
      if (version === template.version) return null;
      await customFieldTables(tx, record).setLink(templateId, {
        version: template.version,
      });
      return {
        template: { id: template.id, name: template.name, change: "upgraded" },
      };
    });
  }

  hideField(
    record: RecordRef,
    templateId: string,
    fieldId: string,
    origin: ChangeOrigin,
  ): Promise<boolean> {
    return this.write(record, origin, async (tx) => {
      const { template, hidden_field_ids } = await this.linkOf(
        tx,
        record,
        templateId,
      );
      const field = template.fields.find(({ id }) => id === fieldId);
      if (!field) throw customFieldNotFound();
      if (hidden_field_ids.includes(fieldId)) return null;
      await customFieldTables(tx, record).setLink(templateId, {
        hidden_field_ids: [...hidden_field_ids, fieldId],
      });
      return {
        customFields: [{ id: field.id, label: field.label }],
        template: {
          id: template.id,
          name: template.name,
          change: "field_removed",
        },
      };
    });
  }

  saveValues(
    record: RecordRef,
    writes: CustomValueWrite[],
    origin: ChangeOrigin,
  ): Promise<boolean> {
    return this.write(record, origin, async (tx) => {
      const before = new Map(
        (await customFieldTables(tx, record).values()).map((row) => [
          row.field_id,
          row.value,
        ]),
      );
      const labels = await writeCustomValues(tx, record, writes);
      const customFields = writes
        .filter(
          ({ fieldId, value }) =>
            !isDeepStrictEqual(before.get(fieldId) ?? null, value),
        )
        .map(({ fieldId }) => ({
          id: fieldId,
          label: labels.get(fieldId) ?? "",
        }));
      return customFields.length > 0 ? { customFields } : null;
    });
  }

  /** Held, like in the triggers: a save waits, so its version and its fields
   *  are of the same one. */
  private holdTemplate(
    tx: Prisma.TransactionClient,
    { accountId }: RecordRef,
    templateId: string,
  ): Promise<unknown> {
    return tx.$queryRaw`
      SELECT 1 FROM custom_field_template
      WHERE id = ${templateId} AND account_id = ${accountId}
      FOR SHARE`;
  }

  private async linkOf(
    tx: Prisma.TransactionClient,
    record: RecordRef,
    templateId: string,
  ): Promise<LinkRow> {
    const links = await customFieldTables(tx, record).links();
    const link = links.find(({ template_id }) => template_id === templateId);
    if (!link) throw customTemplateNotFound();
    return link;
  }

  /** Holds the record while `run` writes, and logs the change it returns;
   *  false when there is no such record. */
  private async write(
    record: RecordRef,
    origin: ChangeOrigin,
    run: (
      tx: Prisma.TransactionClient,
    ) => Promise<CustomFieldsChangeDTO | null>,
  ): Promise<boolean> {
    const { kind, accountId, id } = record;
    try {
      return await inTransaction(async (tx) => {
        if (!(await customFieldTables(tx, record).lock())) return false;
        const payload = await run(tx);
        if (!payload) return true;
        await appendAccountEvents(tx, {
          accountId,
          origin,
          payload,
          ...(kind === "contact"
            ? { type: "contact.updated", contactId: id }
            : {
                type: "deal.updated",
                ...(await eventSubjectOf(tx, accountId, { dealId: id })),
              }),
        });
        return true;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
