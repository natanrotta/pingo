import { randomUUID } from "node:crypto";
import type { ContactImportMappingDTO } from "@pingo/shared-types";
import { contactImportRunning } from "@modules/contacts/application/service/contact-errors";
import {
  ContactImport,
  type ContactImportProps,
} from "@modules/contacts/domain/entity/contact-import.entity";
import type {
  ContactImportBatch,
  ContactImportPage,
  IContactImportsRepository,
} from "@modules/contacts/domain/repository/contact-imports-repository.interface";
import type { PagePosition } from "@shared/util/page-cursor";

interface Row extends ContactImportProps {
  file: Uint8Array | null;
  deletedAt: Date | null;
}

/** In-memory imports for specs; `told` keeps what went to the live stream. */
export class InMemoryContactImportsRepository implements IContactImportsRepository {
  readonly rows = new Map<string, Row>();
  readonly told: ContactImport[] = [];
  private clock = Date.parse("2026-12-06T10:00:00.000Z");

  seed(overrides: Partial<Row> = {}): ContactImport {
    const row: Row = {
      id: randomUUID(),
      accountId: "a",
      status: "PENDING",
      fileName: "contatos.csv",
      mapping: {},
      totalRows: 0,
      processedRows: 0,
      counters: { created: 0, updated: 0, skipped: 0, failed: 0 },
      errorCode: null,
      startedAt: null,
      completedAt: null,
      createdAt: new Date((this.clock += 1000)),
      file: null,
      deletedAt: null,
      ...overrides,
    };
    this.rows.set(row.id, row);
    return new ContactImport(row);
  }

  private live(accountId: string, id: string): Row | null {
    const row = this.rows.get(id);
    return row && row.accountId === accountId && !row.deletedAt ? row : null;
  }

  private tell(row: Row): ContactImport {
    const entity = new ContactImport({ ...row, counters: { ...row.counters } });
    this.told.push(entity);
    return entity;
  }

  async create(data: {
    accountId: string;
    fileName: string;
    file: Uint8Array;
    totalRows: number;
  }): Promise<ContactImport> {
    return this.seed({ ...data });
  }

  async findById(accountId: string, id: string): Promise<ContactImport | null> {
    const row = this.live(accountId, id);
    return row ? new ContactImport(row) : null;
  }

  async findFile(accountId: string, id: string): Promise<Uint8Array | null> {
    return this.live(accountId, id)?.file ?? null;
  }

  async findProcessing(accountId: string): Promise<ContactImport | null> {
    const row = [...this.rows.values()].find(
      (item) =>
        item.accountId === accountId &&
        item.status === "PROCESSING" &&
        !item.deletedAt,
    );
    return row ? new ContactImport(row) : null;
  }

  async page(
    accountId: string,
    { after, limit }: { after?: PagePosition; limit: number },
  ): Promise<ContactImportPage> {
    const rows = [...this.rows.values()]
      .filter(
        (row) =>
          row.accountId === accountId &&
          !row.deletedAt &&
          row.status !== "PENDING",
      )
      .sort(
        (x, y) =>
          y.createdAt.getTime() - x.createdAt.getTime() ||
          y.id.localeCompare(x.id),
      )
      .filter(
        (row) =>
          !after ||
          row.createdAt < after.at ||
          (row.createdAt.getTime() === after.at.getTime() && row.id < after.id),
      );
    const shown = rows.slice(0, limit);
    const last = shown.at(-1);
    return {
      imports: shown.map((row) => new ContactImport(row)),
      next:
        rows.length > limit && last
          ? { at: last.createdAt, id: last.id }
          : null,
    };
  }

  async discardPending(accountId: string): Promise<void> {
    for (const row of this.rows.values()) {
      if (row.accountId === accountId && row.status === "PENDING") {
        row.deletedAt = new Date();
        row.file = null;
      }
    }
  }

  async start(
    accountId: string,
    id: string,
    mapping: ContactImportMappingDTO,
  ): Promise<ContactImport | null> {
    const row = this.live(accountId, id);
    if (!row || row.status !== "PENDING") return null;
    if (await this.findProcessing(accountId)) throw contactImportRunning();
    Object.assign(row, {
      status: "PROCESSING",
      mapping,
      startedAt: new Date(),
    });
    return this.tell(row);
  }

  async recordBatch(
    accountId: string,
    id: string,
    { from, rows, counters }: ContactImportBatch,
  ): Promise<ContactImport | null> {
    const row = this.live(accountId, id);
    if (!row || row.status !== "PROCESSING" || row.processedRows !== from) {
      return null;
    }
    row.processedRows = from + rows;
    row.counters = {
      created: row.counters.created + counters.created,
      updated: row.counters.updated + counters.updated,
      skipped: row.counters.skipped + counters.skipped,
      failed: row.counters.failed + counters.failed,
    };
    return this.tell(row);
  }

  async finish(
    accountId: string,
    id: string,
    end:
      | { status: "COMPLETED" | "CANCELED" }
      | { status: "FAILED"; errorCode: string },
  ): Promise<ContactImport | null> {
    const row = this.live(accountId, id);
    if (!row || row.status !== "PROCESSING") return null;
    Object.assign(row, {
      status: end.status,
      errorCode: end.status === "FAILED" ? end.errorCode : null,
      completedAt: new Date(),
      file: null,
    });
    return this.tell(row);
  }

  async remove(accountId: string, id: string): Promise<boolean> {
    const row = this.live(accountId, id);
    if (!row || row.status === "PROCESSING") return false;
    row.deletedAt = new Date();
    row.file = null;
    return true;
  }

  async discardStalePendingInternal(before: Date): Promise<number> {
    let count = 0;
    for (const row of this.rows.values()) {
      if (
        row.status === "PENDING" &&
        !row.deletedAt &&
        row.createdAt < before
      ) {
        row.deletedAt = new Date();
        row.file = null;
        count += 1;
      }
    }
    return count;
  }

  async processingInternal(): Promise<
    Array<{ accountId: string; id: string }>
  > {
    return [...this.rows.values()]
      .filter((row) => row.status === "PROCESSING" && !row.deletedAt)
      .map(({ accountId, id }) => ({ accountId, id }));
  }
}
