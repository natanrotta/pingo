import { injectable } from "tsyringe";
import {
  type CustomFieldOptionDTO,
  type CustomFieldValue,
  MAX_CUSTOM_TEMPLATES_PER_RECORD,
} from "@pingo/shared-types";
import {
  customFieldTables,
  writeCustomValues,
} from "@core/database/custom-field-tables";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { inTransaction } from "@core/database/transaction";
import type { Prisma } from "@generated/prisma/client";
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

  link(record: RecordRef, templateId: string): Promise<boolean> {
    return this.write(record, async (tx) => {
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
      if (before && !before.deleted_at) return;
      if ((await tables.links()).length >= MAX_CUSTOM_TEMPLATES_PER_RECORD)
        throw customRecordLimit(MAX_CUSTOM_TEMPLATES_PER_RECORD);
      const link = { version: template.version, created_at: new Date() };
      if (before) {
        await tables.setLink(templateId, {
          ...link,
          deleted_at: null,
          hidden_field_ids: [],
        });
        return;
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
    });
  }

  unlink(record: RecordRef, templateId: string): Promise<boolean> {
    return this.write(record, async (tx) => {
      await this.holdTemplate(tx, record, templateId);
      const archived = await tx.custom_field_template.count({
        where: {
          id: templateId,
          account_id: record.accountId,
          deleted_at: null,
          archived_at: { not: null },
        },
      });
      if (archived) throw customTemplateArchived();
      await customFieldTables(tx, record).setLink(templateId, {
        deleted_at: new Date(),
      });
    });
  }

  upgrade(record: RecordRef, templateId: string): Promise<boolean> {
    return this.write(record, async (tx) => {
      await this.holdTemplate(tx, record, templateId);
      const link = await this.linkOf(tx, record, templateId);
      await customFieldTables(tx, record).setLink(templateId, {
        version: link.template.version,
      });
    });
  }

  hideField(
    record: RecordRef,
    templateId: string,
    fieldId: string,
  ): Promise<boolean> {
    return this.write(record, async (tx) => {
      const link = await this.linkOf(tx, record, templateId);
      if (!link.template.fields.some(({ id }) => id === fieldId))
        throw customFieldNotFound();
      await customFieldTables(tx, record).setLink(templateId, {
        hidden_field_ids: [...new Set([...link.hidden_field_ids, fieldId])],
      });
    });
  }

  saveValues(record: RecordRef, writes: CustomValueWrite[]): Promise<boolean> {
    return this.write(record, (tx) => writeCustomValues(tx, record, writes));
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

  /** Holds the record while `run` writes; false when there is no such one. */
  private async write(
    record: RecordRef,
    run: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<boolean> {
    try {
      return await inTransaction(async (tx) => {
        if (!(await customFieldTables(tx, record).lock())) return false;
        await run(tx);
        return true;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
