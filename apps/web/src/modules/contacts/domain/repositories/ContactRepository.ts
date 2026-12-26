import type {
  BulkContactsInput,
  BulkContactsResult,
  Contact,
  ContactHistory,
  ContactHistoryKind,
  ContactListQuery,
  ContactPage,
  CreateContactInput,
  UpdateContactInput,
} from "@/modules/contacts/domain/entities/Contact";

export interface ContactRepository {
  /** A page of the contacts that match, the newest first. */
  list(query: ContactListQuery, signal?: AbortSignal): Promise<ContactPage>;
  /** A live contact of the account (404 when deleted or not its). */
  get(id: string, signal?: AbortSignal): Promise<Contact>;
  /** What happened to the contact, the newest first: every kind, or one. */
  getHistory(
    id: string,
    kind: ContactHistoryKind | null,
    signal?: AbortSignal,
  ): Promise<ContactHistory>;
  create(input: CreateContactInput): Promise<Contact>;
  update(id: string, input: UpdateContactInput): Promise<Contact>;
  delete(id: string): Promise<void>;
  /** Adds or removes one tag on some contacts, or deletes them. */
  bulk(input: BulkContactsInput): Promise<BulkContactsResult>;
}
