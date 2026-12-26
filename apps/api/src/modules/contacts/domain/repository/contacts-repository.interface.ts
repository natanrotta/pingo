import type {
  AvatarRef,
  ContactEmailFilter,
  ContactSource,
  TagMatch,
} from "@pingo/shared-types";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { NewRecordFields } from "@modules/custom-fields/domain/value-object/custom-field-value";
import type { PagePosition } from "@shared/util/page-cursor";
import type { Contact, ContactNameSource } from "../entity/contact.entity";
import type { Phone } from "../value-object/phone";

/** E-mail campaigns of the account: the contact is a recipient, not skipped,
 *  of every one of `participated` and of none of `notParticipated`, and
 *  opened, or clicked, every one of the others. */
export interface ContactCampaignFilter {
  participated?: string[];
  notParticipated?: string[];
  opened?: string[];
  clicked?: string[];
}

export interface ContactFilter {
  search?: string;
  tagIds?: string[];
  tagMatch: TagMatch;
  email: ContactEmailFilter;
  createdFrom?: Date;
  createdTo?: Date;
  campaigns?: ContactCampaignFilter;
  includeTotal?: boolean;
  after?: PagePosition;
  limit: number;
}

export interface ContactPage {
  contacts: Contact[];
  next: PagePosition | null;
  total?: number;
}

export interface CreateContactData {
  accountId: string;
  name: string;
  nameSource: ContactNameSource;
  email: string | null;
  phone: Phone | null;
  tagIds: string[];
  source: ContactSource;
  /** Absent, it gets the templates that apply to every new contact. */
  customFields?: NewRecordFields | undefined;
  origin: ChangeOrigin;
}

/** What is absent stays; `null` clears. */
export interface ContactChanges {
  name?: string;
  nameSource?: ContactNameSource;
  email?: string | null;
  phone?: Phone | null;
  /** The whole set. */
  tagIds?: string[];
  /** Added to the ones it has. */
  addTagIds?: string[];
  avatarRef?: AvatarRef;
}

export type ContactBulkTagAction = "addTag" | "removeTag";

/** Contacts picked one by one, or every contact a filter of the list
 *  matches. */
export type ContactAudienceSelection =
  | { contactIds: string[] }
  | {
      search?: string;
      tagIds?: string[];
      tagMatch: TagMatch;
      campaigns?: ContactCampaignFilter;
    };

/** Who a contact is to a message sent to it. */
export interface ContactAudienceMember {
  id: string;
  name: string;
  email: string | null;
  /** E.164. */
  phone: string | null;
}

/**
 * The e-mail is one live contact's per account (409 `CONTACT_EMAIL_TAKEN`), and
 * so is the phone (409 `CONTACT_PHONE_TAKEN`). A phone that only a deleted
 * contact still holds goes to whom asks for it. Deleting is final: a deleted
 * contact is never brought back, and its chats and deals are deleted with it.
 * Every write logs, in its transaction, what it really changed.
 */
export interface IContactsRepository {
  list(accountId: string, filter: ContactFilter): Promise<ContactPage>;
  findById(accountId: string, id: string): Promise<Contact | null>;
  /** The live contact an import line is about: the one with the e-mail, else
   *  the one with the phone. A deleted one is nobody's: the line creates a new
   *  contact, which takes the phone. */
  findForImport(
    accountId: string,
    email: string | null,
    e164: string | null,
  ): Promise<Contact | null>;
  create(data: CreateContactData): Promise<Contact>;
  /** null when the account has no such live contact. */
  update(
    accountId: string,
    id: string,
    changes: ContactChanges,
    origin: ChangeOrigin,
  ): Promise<Contact | null>;
  softDelete(
    accountId: string,
    id: string,
    origin: ChangeOrigin,
  ): Promise<boolean>;
  /** Each returns how many of the account's live contacts it reached; the
   *  other ids are ignored. */
  bulkTag(
    accountId: string,
    ids: string[],
    action: ContactBulkTagAction,
    tagId: string,
    origin: ChangeOrigin,
  ): Promise<number>;
  bulkDelete(
    accountId: string,
    ids: string[],
    origin: ChangeOrigin,
  ): Promise<number>;
  /** The account's live contacts of a selection, the oldest first, at most
   *  `limit`: the audience of an e-mail campaign (`email-marketing`). */
  findAudience(
    accountId: string,
    selection: ContactAudienceSelection,
    limit: number,
  ): Promise<ContactAudienceMember[]>;
}
