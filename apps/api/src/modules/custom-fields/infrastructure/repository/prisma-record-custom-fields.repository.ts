import { injectable } from "tsyringe";
import {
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
} from "@modules/custom-fields/domain/repository/record-custom-fields-repository.interface";
import {
  customRecordLimit,
  customTemplateNotFound,
} from "@modules/custom-fields/domain/value-object/custom-field-errors";
import type { CustomValueWrite } from "@modules/custom-fields/domain/value-object/custom-field-value";
import { toTemplate } from "./prisma-custom-field-templates.repository";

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
        templates: links.map(({ template }) => toTemplate(template)),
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
      // Held, like in the triggers: a save that changes a type waits for it.
      await tx.$queryRaw`
        SELECT 1 FROM custom_field_template
        WHERE id = ${templateId} AND account_id = ${record.accountId}
        FOR SHARE`;
      const template = await tx.custom_field_template.findFirst({
        where: {
          id: templateId,
          account_id: record.accountId,
          deleted_at: null,
        },
        include: { fields: { where: { deleted_at: null } } },
      });
      if (!template) throw customTemplateNotFound();
      const before = await tables.linkOf(templateId);
      if (before && !before.deleted_at) return;
      if ((await tables.links()).length >= MAX_CUSTOM_TEMPLATES_PER_RECORD)
        throw customRecordLimit(MAX_CUSTOM_TEMPLATES_PER_RECORD);
      const now = new Date();
      if (before) {
        await tables.setLink(templateId, { deleted_at: null, created_at: now });
        return;
      }
      await tables.createLinks([{ template_id: templateId, created_at: now }]);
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
      await customFieldTables(tx, record).setLink(templateId, {
        deleted_at: new Date(),
      });
    });
  }

  saveValues(record: RecordRef, writes: CustomValueWrite[]): Promise<boolean> {
    return this.write(record, (tx) => writeCustomValues(tx, record, writes));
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
