import type {
  ContactImport,
  ContactImportMapping,
  ContactImportPage,
  ContactImportPreview,
} from "@/modules/contacts/domain/entities/ContactImport";

export interface ContactImportUploadOptions {
  /** From 0 to 1, as the file goes up. */
  onProgress: (ratio: number) => void;
}

export interface ContactImportRepository {
  /** Sends the CSV: it waits for its mapping (an earlier one never started is
   *  dropped). */
  upload(
    file: File,
    options: ContactImportUploadOptions,
  ): Promise<ContactImportPreview>;
  /** Starts it with the mapping: it runs in the background. */
  start(id: string, mapping: ContactImportMapping): Promise<ContactImport>;
  /** Stops one running (null when it had not started and was dropped). */
  cancel(id: string): Promise<ContactImport | null>;
  /** Takes it off the history (the contacts it imported stay). */
  remove(id: string): Promise<void>;
  /** The one running in the account, if any. */
  active(signal?: AbortSignal): Promise<ContactImport | null>;
  get(id: string, signal?: AbortSignal): Promise<ContactImport>;
  /** The ones that started, the most recent first. */
  list(
    query: { cursor?: string; limit: number },
    signal?: AbortSignal,
  ): Promise<ContactImportPage>;
}
