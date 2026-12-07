import { injectable } from "tsyringe";
import type {
  ContactImportMappingDTO,
  ContactImportStatus,
} from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import {
  Prisma,
  type contact_import as PrismaContactImport,
} from "@generated/prisma/client";
import { contactImportRunning } from "@modules/contacts/application/service/contact-errors";
import { ContactImport } from "@modules/contacts/domain/entity/contact-import.entity";
import type {
  ContactImportBatch,
  ContactImportPage,
  IContactImportsRepository,
} from "@modules/contacts/domain/repository/contact-imports-repository.interface";
import type { PagePosition } from "@shared/util/page-cursor";

/** The dashboards' channel (`pg-live-events.listener.ts`). */
const LIVE_EVENTS = "live_events";

/** Every column but the file, which only the reads that need it take. */
const COLUMNS = {
  id: true,
  account_id: true,
  status: true,
  file_name: true,
  mapping: true,
  total_rows: true,
  processed_rows: true,
  created_count: true,
  updated_count: true,
  skipped_count: true,
  failed_count: true,
  error_code: true,
  started_at: true,
  completed_at: true,
  created_at: true,
} as const satisfies Prisma.contact_importSelect;

type Row = Pick<PrismaContactImport, keyof typeof COLUMNS>;

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === "P2002";

const toEntity = (row: Row): ContactImport =>
  new ContactImport({
    id: row.id,
    accountId: row.account_id,
    status: row.status,
    fileName: row.file_name,
    mapping: (row.mapping ?? {}) as ContactImportMappingDTO,
    totalRows: row.total_rows,
    processedRows: row.processed_rows,
    counters: {
      created: row.created_count,
      updated: row.updated_count,
      skipped: row.skipped_count,
      failed: row.failed_count,
    },
    errorCode: row.error_code,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    createdAt: row.created_at,
  });

@injectable()
export class PrismaContactImportsRepository implements IContactImportsRepository {
  async create(data: {
    accountId: string;
    fileName: string;
    file: Uint8Array;
    totalRows: number;
  }): Promise<ContactImport> {
    try {
      const row = await prisma.contact_import.create({
        data: {
          account_id: data.accountId,
          file_name: data.fileName,
          file: Buffer.from(data.file),
          total_rows: data.totalRows,
        },
        select: COLUMNS,
      });
      return toEntity(row);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findById(accountId: string, id: string): Promise<ContactImport | null> {
    try {
      const row = await prisma.contact_import.findFirst({
        where: { id, account_id: accountId, deleted_at: null },
        select: COLUMNS,
      });
      return row ? toEntity(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findFile(accountId: string, id: string): Promise<Uint8Array | null> {
    try {
      const row = await prisma.contact_import.findFirst({
        where: { id, account_id: accountId, deleted_at: null },
        select: { file: true },
      });
      return row?.file ?? null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findProcessing(accountId: string): Promise<ContactImport | null> {
    try {
      const row = await prisma.contact_import.findFirst({
        where: {
          account_id: accountId,
          status: "PROCESSING",
          deleted_at: null,
        },
        select: COLUMNS,
      });
      return row ? toEntity(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async page(
    accountId: string,
    { after, limit }: { after?: PagePosition; limit: number },
  ): Promise<ContactImportPage> {
    try {
      const rows = await prisma.contact_import.findMany({
        where: {
          account_id: accountId,
          deleted_at: null,
          status: { not: "PENDING" },
          ...(after
            ? {
                OR: [
                  { created_at: { lt: after.at } },
                  { created_at: after.at, id: { lt: after.id } },
                ],
              }
            : {}),
        },
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        take: limit + 1,
        select: COLUMNS,
      });
      const shown = rows.slice(0, limit);
      const last = shown.at(-1);
      return {
        imports: shown.map(toEntity),
        next:
          rows.length > limit && last
            ? { at: last.created_at, id: last.id }
            : null,
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async discardPending(accountId: string): Promise<void> {
    try {
      await prisma.contact_import.updateMany({
        where: { account_id: accountId, status: "PENDING", deleted_at: null },
        data: { deleted_at: new Date(), file: null },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async start(
    accountId: string,
    id: string,
    mapping: ContactImportMappingDTO,
  ): Promise<ContactImport | null> {
    try {
      return await this.changeAndTell(accountId, id, (db) =>
        db.contact_import.updateMany({
          where: {
            id,
            account_id: accountId,
            status: "PENDING",
            deleted_at: null,
          },
          data: { status: "PROCESSING", mapping, started_at: new Date() },
        }),
      );
    } catch (error) {
      // The partial unique index: another import of the account runs.
      if (isUniqueViolation(error)) throw contactImportRunning();
      throw mapPrismaError(error);
    }
  }

  async recordBatch(
    accountId: string,
    id: string,
    { from, rows, counters }: ContactImportBatch,
  ): Promise<ContactImport | null> {
    try {
      return await this.changeAndTell(accountId, id, (db) =>
        db.contact_import.updateMany({
          where: {
            id,
            account_id: accountId,
            status: "PROCESSING",
            processed_rows: from,
            deleted_at: null,
          },
          data: {
            processed_rows: from + rows,
            created_count: { increment: counters.created },
            updated_count: { increment: counters.updated },
            skipped_count: { increment: counters.skipped },
            failed_count: { increment: counters.failed },
          },
        }),
      );
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async finish(
    accountId: string,
    id: string,
    end:
      | { status: "COMPLETED" | "CANCELED" }
      | { status: "FAILED"; errorCode: string },
  ): Promise<ContactImport | null> {
    try {
      return await this.changeAndTell(accountId, id, (db) =>
        db.contact_import.updateMany({
          where: {
            id,
            account_id: accountId,
            status: "PROCESSING",
            deleted_at: null,
          },
          data: {
            status: end.status as ContactImportStatus,
            error_code: end.status === "FAILED" ? end.errorCode : null,
            completed_at: new Date(),
            file: null,
          },
        }),
      );
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async remove(accountId: string, id: string): Promise<boolean> {
    try {
      const { count } = await prisma.contact_import.updateMany({
        where: {
          id,
          account_id: accountId,
          status: { not: "PROCESSING" },
          deleted_at: null,
        },
        data: { deleted_at: new Date(), file: null },
      });
      return count > 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async discardStalePendingInternal(before: Date): Promise<number> {
    try {
      const { count } = await prisma.contact_import.updateMany({
        where: {
          status: "PENDING",
          deleted_at: null,
          created_at: { lt: before },
        },
        data: { deleted_at: new Date(), file: null },
      });
      return count;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async processingInternal(): Promise<
    Array<{ accountId: string; id: string }>
  > {
    try {
      const rows = await prisma.contact_import.findMany({
        where: { status: "PROCESSING", deleted_at: null },
        select: { id: true, account_id: true },
      });
      return rows.map((row) => ({ accountId: row.account_id, id: row.id }));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  /** Makes the change and, when it applied, tells the account's dashboards
   *  (`{a, t, i}`) in the same transaction: the notice leaves only with the
   *  commit, and a notice that cannot be sent undoes the change instead of
   *  leaving it untold behind an error. Null when the change did not apply. */
  private changeAndTell(
    accountId: string,
    id: string,
    change: (db: Prisma.TransactionClient) => Promise<{ count: number }>,
  ): Promise<ContactImport | null> {
    return prisma.$transaction(async (tx) => {
      const { count } = await change(tx);
      if (count === 0) return null;
      const row = await tx.contact_import.findFirst({
        where: { id, account_id: accountId, deleted_at: null },
        select: COLUMNS,
      });
      if (!row) return null;
      const found = toEntity(row);
      const notice = JSON.stringify({
        a: accountId,
        t: "contact_import.progress",
        i: found.toProgress(),
      });
      await tx.$executeRaw`SELECT pg_notify(${LIVE_EVENTS}, ${notice})`;
      return found;
    });
  }
}
