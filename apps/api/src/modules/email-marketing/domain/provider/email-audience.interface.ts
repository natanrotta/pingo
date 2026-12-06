import type { TagMatch } from "@pingo/shared-types";

/** Contacts picked one by one, or every contact a filter matches. */
export type AudienceSelection =
  | { contactIds: string[] }
  | { search?: string; tagIds?: string[]; tagMatch: TagMatch };

export interface AudienceContact {
  id: string;
  name: string;
  /** `null`: the contact has none (it is never sent to). */
  email: string | null;
  /** The address is on the account's suppression list (never sent to). */
  emailUnsubscribed: boolean;
}

/**
 * The account's contacts, as a campaign reads them: who is in an audience
 * when it is saved, and who each recipient is when it is sent (a deleted
 * contact is absent), each with whether the account suppresses its address.
 * Owned here so `email-marketing` never reads the
 * contacts' tables itself.
 */
export interface IEmailAudience {
  /** Live contacts only, the oldest first, at most `limit`. */
  find(
    accountId: string,
    selection: AudienceSelection,
    limit: number,
  ): Promise<AudienceContact[]>;
}
