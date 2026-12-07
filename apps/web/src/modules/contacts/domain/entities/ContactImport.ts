/**
 * The imports of contacts from a CSV file. The wire contract is declared once
 * in `@pingo/shared-types`.
 */
import type {
  ContactImportCountersDTO,
  ContactImportDTO,
  ContactImportMappingDTO,
  ContactImportPageDTO,
  ContactImportPreviewDTO,
  ContactImportProgressDTO,
} from "@pingo/shared-types";

export type {
  ContactImportField,
  ContactImportStatus,
} from "@pingo/shared-types";
export {
  CONTACT_IMPORT_FIELDS,
  CONTACT_IMPORT_IDENTIFIER_FIELDS,
  CONTACT_IMPORT_MAX_BYTES,
  CONTACT_IMPORT_MAX_ROWS,
} from "@pingo/shared-types";

export type ContactImport = ContactImportDTO;
export type ContactImportCounters = ContactImportCountersDTO;
/** Each column of the file → its field; a column left out is not imported. */
export type ContactImportMapping = ContactImportMappingDTO;
export type ContactImportPage = ContactImportPageDTO;
/** The file waiting for its mapping: its columns and first lines. */
export type ContactImportPreview = ContactImportPreviewDTO;
export type ContactImportProgress = ContactImportProgressDTO;

/** The lines the import read, whatever came of each. */
export const rowsDoneOf = (counters: ContactImportCounters): number =>
  counters.created + counters.updated + counters.skipped + counters.failed;
