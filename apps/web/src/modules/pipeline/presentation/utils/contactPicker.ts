import { type Contact, type ContactFilter, NO_CAMPAIGN_FILTER } from "@/modules/contacts";

/** Contacts a page of a picker's list brings: more come as it scrolls. */
export const CONTACT_PAGE_SIZE = 20;

/** Every contact of the base, or the ones the search (and tags) find on the
 *  server. */
export const contactSearchFilter = (search: string, tagIds: string[] = []): ContactFilter => ({
  search,
  tagIds,
  tagMatch: "any",
  email: "any",
  createdFrom: null,
  createdTo: null,
  campaigns: NO_CAMPAIGN_FILTER,
});

/** The line under a contact's name: its e-mail, else its phone. */
export const contactDetailOf = (contact: Contact): string =>
  contact.email ?? contact.phone?.e164 ?? "";
