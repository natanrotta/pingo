import type {
  ContactImportCountersDTO,
  ContactImportMappingDTO,
} from "@pingo/shared-types";
import type { PagePosition } from "@shared/util/page-cursor";
import type { ContactImport } from "../entity/contact-import.entity";

export interface ContactImportPage {
  imports: ContactImport[];
  /** Where the next page starts; null on the last one. */
  next: PagePosition | null;
}

/** What a batch of lines did. */
export interface ContactImportBatch {
  /** The lines read before it: a batch applies only from there, so one run
   *  twice is counted once. */
  from: number;
  /** The lines read with it. */
  rows: number;
  counters: ContactImportCountersDTO;
}

/**
 * The imports of an account. Every change of one that is not PENDING is told
 * on the live stream (`contact_import.progress`). A removed import (or a
 * PENDING one left behind) is not found.
 */
export interface IContactImportsRepository {
  create(data: {
    accountId: string;
    fileName: string;
    file: Uint8Array;
    totalRows: number;
  }): Promise<ContactImport>;
  findById(accountId: string, id: string): Promise<ContactImport | null>;
  /** With its file; null when it has none (it ended). */
  findFile(accountId: string, id: string): Promise<Uint8Array | null>;
  /** The one PROCESSING, if any. */
  findProcessing(accountId: string): Promise<ContactImport | null>;
  /** The ones that started, the most recent first. */
  page(
    accountId: string,
    query: { after?: PagePosition; limit: number },
  ): Promise<ContactImportPage>;
  /** Removes the PENDING ones (uploaded and never started). */
  discardPending(accountId: string): Promise<void>;
  /** PENDING → PROCESSING with the mapping; null when it was not PENDING.
   *  409 `CONTACT_IMPORT_RUNNING` when another one runs. */
  start(
    accountId: string,
    id: string,
    mapping: ContactImportMappingDTO,
  ): Promise<ContactImport | null>;
  /** Adds a batch while it is PROCESSING and at `batch.from`; null when it
   *  is not (it was canceled, or the batch was counted already). */
  recordBatch(
    accountId: string,
    id: string,
    batch: ContactImportBatch,
  ): Promise<ContactImport | null>;
  /** PROCESSING → an end (its file goes); null when it was not PROCESSING. */
  finish(
    accountId: string,
    id: string,
    end:
      | { status: "COMPLETED" | "CANCELED" }
      | { status: "FAILED"; errorCode: string },
  ): Promise<ContactImport | null>;
  /** Removes it, unless it is PROCESSING. */
  remove(accountId: string, id: string): Promise<boolean>;
  /** System-triggered (the sweep): removes the PENDING imports of every
   *  account uploaded before `before` (a file left behind); how many. */
  discardStalePendingInternal(before: Date): Promise<number>;
  /** System-triggered (the boot): the PROCESSING imports of every account. */
  processingInternal(): Promise<Array<{ accountId: string; id: string }>>;
}
