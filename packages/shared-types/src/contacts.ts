// ------------------------------------------------------------------
// Contacts — the people of the account, with e-mail, phone and tags.
// ------------------------------------------------------------------

import type { AvatarRef } from "./avatars.js";
import type { NewRecordCustomFieldsDTO } from "./custom-fields.js";
import type { ErrorCode } from "./error-codes.js";

/** The keys of the tag palette: the web picks the shade for each theme. */
export const TAG_COLORS = [
  "blue",
  "sky",
  "teal",
  "green",
  "purple",
  "pink",
  "red",
  "gray",
  "indigo",
  "petrol",
  "mint",
  "lime",
  "violet",
  "fuchsia",
  "wine",
  "slate",
] as const;

export type TagColor = (typeof TAG_COLORS)[number];

export const CONTACT_SOURCES = [
  "CHANNEL",
  "MANUAL",
  "MCP",
  "API",
  "IMPORT",
  "WEBHOOK",
] as const;

export type ContactSource = (typeof CONTACT_SOURCES)[number];

/** Contacts with any of the tags, or with all of them. */
export const TAG_MATCHES = ["any", "all"] as const;

export type TagMatch = (typeof TAG_MATCHES)[number];

export const CONTACT_EMAIL_FILTERS = ["any", "with", "without"] as const;

export type ContactEmailFilter = (typeof CONTACT_EMAIL_FILTERS)[number];

export const CONTACT_BULK_ACTIONS = ["addTag", "removeTag", "delete"] as const;

export type ContactBulkAction = (typeof CONTACT_BULK_ACTIONS)[number];

/** The most contacts one import or MCP contact action takes. */
export const MAX_CONTACTS_PER_BATCH = 500;

/** The most campaign ids each list of `ListContactsRequestDTO.campaigns`
 *  takes. */
export const MAX_CONTACT_CAMPAIGN_FILTERS = 20;

/** Contacts by the e-mail campaigns of the account they were in. A contact
 *  "participated" in a campaign when it is one of its recipients and was not
 *  skipped (no e-mail, unsubscribed, deleted, canceled before the send). Every
 *  id of `participated` must hold, and none of `notParticipated`; every one of
 *  `opened` and of `clicked` is a campaign whose e-mail it opened or clicked.
 *  An id that is not a campaign of the account matches no contact. */
export interface ContactCampaignFilterDTO {
  participated?: string[];
  notParticipated?: string[];
  opened?: string[];
  clicked?: string[];
}

export interface TagDTO {
  id: string;
  label: string;
  color: TagColor;
}

/** `GET /tags` item. */
export interface TagWithCountDTO extends TagDTO {
  /** Live contacts that have it. */
  contactCount: number;
}

/** `GET /tags/page?search&cursor&limit` query: by label (A→Z), a page at a
 *  time, for a picker. */
export interface ListTagPageQueryDTO {
  /** A piece of the label, any case. */
  search?: string;
  /** `nextCursor` of the previous page. */
  cursor?: string;
  /** 1–100; 20 when not given. */
  limit?: number;
}

/** `GET /tags/page` 200. */
export interface TagPageDTO {
  tags: TagWithCountDTO[];
  nextCursor: string | null;
}

export interface ContactPhoneDTO {
  /** `+5548991023381`. */
  e164: string;
  /** ISO 3166 region of the number (`BR`). */
  country: string;
  /** The digits after the country code. */
  nationalNumber: string;
}

export interface ContactDTO {
  id: string;
  name: string;
  email: string | null;
  phone: ContactPhoneDTO | null;
  /** The person's Instagram username, without the `@`, when a conversation
   *  on Instagram made it known. Read only. */
  instagramUsername: string | null;
  /** The illustration shown when there is no photo. Drawn at random when the
   *  contact is created; the user may pick another one. */
  avatarRef: AvatarRef;
  tags: TagDTO[];
  source: ContactSource;
  createdAt: string;
  updatedAt: string;
}

/** A phone as typed, in any mask, and the country to read it in (BR when
 *  none). A number with `+` carries its own country. */
export interface ContactPhoneInputDTO {
  number: string;
  country?: string;
}

/** `POST /contacts/list` body. */
export interface ListContactsRequestDTO {
  /** Name, e-mail, or a piece of the phone in any format. */
  search?: string;
  tagIds?: string[];
  tagMatch?: TagMatch;
  email?: ContactEmailFilter;
  /** ISO 8601 instants with their offset: the browser's own day bounds. */
  createdFrom?: string;
  createdTo?: string;
  /** Up to `MAX_CONTACT_CAMPAIGN_FILTERS` ids in each list. */
  includeTotal?: boolean;
  campaigns?: ContactCampaignFilterDTO;
  /** `nextCursor` of the previous page. */
  cursor?: string;
  limit?: number;
}

/** `POST /contacts/list` 200: the newest first. */
export interface ContactPageDTO {
  contacts: ContactDTO[];
  nextCursor: string | null;
  /** Omitted only when includeTotal is explicitly false. */
  total?: number;
}

/** `POST /contacts` body. */
export interface CreateContactRequestDTO {
  name: string;
  email?: string;
  phone?: ContactPhoneInputDTO;
  tagIds?: string[];
  customFields?: NewRecordCustomFieldsDTO;
}

/** `PATCH /contacts/:id` body: what is absent stays; `null` clears. */
export interface UpdateContactRequestDTO {
  name?: string;
  email?: string | null;
  phone?: ContactPhoneInputDTO | null;
  /** The whole set: the tags it does not name are taken off. */
  tagIds?: string[];
  avatarRef?: AvatarRef;
}

/** `POST /contacts/bulk` body. */
export interface BulkContactsRequestDTO {
  contactIds: string[];
  action: ContactBulkAction;
  /** For `addTag` and `removeTag`. */
  tagId?: string;
}

/** Internal result of the contact write. The HTTP endpoint returns a BulkOperationDTO. */
export interface BulkContactsResultDTO {
  /** Contacts of the account that the action reached; the others are ignored. */
  affected: number;
}

/** `POST /tags` body. */
export interface CreateTagRequestDTO {
  label: string;
  color: TagColor;
}

/** `PATCH /tags/:id` body. */
export interface UpdateTagRequestDTO {
  label?: string;
  color?: TagColor;
}

/** One line of an import. A line needs an e-mail or a phone. */
export interface ImportContactRowDTO {
  name?: string;
  email?: string;
  phone?: string;
  /** ISO region to read the phone in (BR when none). */
  country?: string;
  /** Tag labels; the ones the account does not have are created. */
  tags?: string[];
}

export interface ImportContactRejectionDTO {
  /** Position of the line in the request. */
  index: number;
  code: ErrorCode;
}

/** A field of a line an import did not apply: the contact keeps its own. */
export type ImportContactKeptField = "name" | "phone";

export interface ImportContactKeptDTO {
  /** Position of the contact's first line in the request. */
  index: number;
  fields: ImportContactKeptField[];
}

/** New tags one import may create; the labels past it are ignored. */
export const MAX_NEW_TAGS_PER_IMPORT = 20;

export interface ImportContactsResultDTO {
  created: number;
  updated: number;
  rejected: ImportContactRejectionDTO[];
  /** Contacts whose name (given by a person) or phone was not the line's:
   *  the one already saved, or the one of the contact's first line. */
  kept: ImportContactKeptDTO[];
  /** New labels past `MAX_NEW_TAGS_PER_IMPORT`, not created nor applied (the
   *  first 100). Labels past 50 on one line are not read at all. */
  ignoredTags: string[];
}

// ------------------------------------------------------------------
// Contact imports — a CSV file, read in the background (`/contacts/imports`).
// ------------------------------------------------------------------

export const CONTACT_IMPORT_STATUSES = [
  /** Uploaded, waiting for its mapping and the start. */
  "PENDING",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
  "CANCELED",
] as const;

export type ContactImportStatus = (typeof CONTACT_IMPORT_STATUSES)[number];

/** The fields a column of the file can fill. */
export const CONTACT_IMPORT_FIELDS = [
  "name",
  "email",
  "phone",
  "tags",
] as const;

export type ContactImportField = (typeof CONTACT_IMPORT_FIELDS)[number];

/** A contact is found by these: at least one of them must be mapped. */
export const CONTACT_IMPORT_IDENTIFIER_FIELDS = [
  "email",
  "phone",
] as const satisfies readonly ContactImportField[];

/** The most lines (after the header) one file takes. */
export const CONTACT_IMPORT_MAX_ROWS = 10_000;

/** The largest file one import takes. */
export const CONTACT_IMPORT_MAX_BYTES = 5 * 1024 * 1024;

/** How the lines went. Their sum is `processedRows`. */
export interface ContactImportCountersDTO {
  /** New contacts. */
  created: number;
  /** Lines that matched a contact already saved (or repeated another line of
   *  the file): it was completed with what it lacked. */
  updated: number;
  /** Lines with no e-mail nor phone. */
  skipped: number;
  /** Lines with an invalid e-mail or phone, or whose e-mail or phone belongs
   *  to another contact. */
  failed: number;
}

/** A column of the file → the field it fills. A column left out is not
 *  imported. */
export type ContactImportMappingDTO = Record<string, ContactImportField>;

export interface ContactImportDTO {
  id: string;
  status: ContactImportStatus;
  fileName: string;
  /** Lines after the header. */
  totalRows: number;
  processedRows: number;
  counters: ContactImportCountersDTO;
  mapping: ContactImportMappingDTO;
  /** Why it failed (an `ErrorCode`), only when FAILED. */
  errorCode: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

/** `POST /contacts/imports` (multipart, `file`) 201: the import waits, with
 *  what the screen needs to map its columns. */
export interface ContactImportPreviewDTO {
  import: ContactImportDTO;
  headers: string[];
  /** The first lines, cell by cell in the order of `headers`. */
  previewRows: string[][];
  /** A guess of each column, by its name. */
  detectedMapping: ContactImportMappingDTO;
}

/** `POST /contacts/imports/:id/start` body. */
export interface StartContactImportRequestDTO {
  mapping: ContactImportMappingDTO;
}

/** `GET /contacts/imports?cursor&limit` 200: the most recent first. */
export interface ContactImportPageDTO {
  imports: ContactImportDTO[];
  nextCursor: string | null;
}

/** What `contact_import.progress` of the live stream carries. */
export interface ContactImportProgressDTO {
  id: string;
  status: ContactImportStatus;
  totalRows: number;
  processedRows: number;
  counters: ContactImportCountersDTO;
}
