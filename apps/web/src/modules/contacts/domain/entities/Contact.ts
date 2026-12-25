/**
 * The contacts of the account and their tags. The wire contract is declared
 * once in `@pingo/shared-types`.
 */
import type {
  HistoryEventKind,
  AccountHistoryDTO,
  BulkContactsRequestDTO,
  BulkContactsResultDTO,
  ContactDTO,
  ContactPageDTO,
  CreateContactRequestDTO,
  CreateTagRequestDTO,
  ListContactsRequestDTO,
  TagDTO,
  TagWithCountDTO,
  UpdateContactRequestDTO,
  UpdateTagRequestDTO,
} from "@pingo/shared-types";

export type {
  ContactEmailFilter,
  ContactSource,
  TagColor,
  TagMatch,
} from "@pingo/shared-types";

export type Contact = ContactDTO;
/** What happened to a contact, and what it is filtered by. */
export type ContactHistory = AccountHistoryDTO;
export type ContactHistoryKind = HistoryEventKind;
export type ContactPage = ContactPageDTO;
export type ContactListQuery = ListContactsRequestDTO;
export type CreateContactInput = CreateContactRequestDTO;
export type UpdateContactInput = UpdateContactRequestDTO;
export type BulkContactsInput = BulkContactsRequestDTO;
export type BulkContactsResult = BulkContactsResultDTO;

export type Tag = TagDTO;
/** A tag and how many contacts have it. */
export type TagWithCount = TagWithCountDTO;
export type CreateTagInput = CreateTagRequestDTO;
export type UpdateTagInput = UpdateTagRequestDTO;

/** The filters of the list: everything of `ContactListQuery` but the page. */
export type ContactFilter = Required<
  Pick<ContactListQuery, "search" | "tagIds" | "tagMatch" | "email">
> & {
  createdFrom: string | null;
  createdTo: string | null;
  campaigns: ContactCampaignFilter;
};

/** The e-mail campaigns a contact was in, and the ones it was not in. */
export interface ContactCampaignFilter {
  participated: string[];
  notParticipated: string[];
}

export const NO_CAMPAIGN_FILTER: ContactCampaignFilter = {
  participated: [],
  notParticipated: [],
};

/** An e-mail campaign the contacts can be filtered by. */
export interface CampaignOption {
  id: string;
  name: string;
}
