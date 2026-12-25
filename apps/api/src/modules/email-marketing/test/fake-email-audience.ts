import type {
  AudienceContact,
  AudienceSelection,
  IEmailAudience,
} from "@modules/email-marketing/domain/provider/email-audience.interface";
import { InMemoryEmailSuppressionsRepository } from "./in-memory-email-suppressions.repository";

type FakeContact = Omit<AudienceContact, "emailUnsubscribed"> & {
  accountId: string;
  tags: string[];
};

/** The account's live contacts for specs, the oldest first; a filter
 *  matches the search on the name or e-mail and `tagIds` on `tags`. Whether
 *  an address is unsubscribed comes from the suppression list, as in the
 *  real adapter. */
export class FakeEmailAudience implements IEmailAudience {
  readonly contacts: FakeContact[] = [];
  /** The recipients of the account's campaigns that were not skipped. */
  readonly participations: { campaignId: string; contactId: string }[] = [];

  constructor(
    readonly suppressions = new InMemoryEmailSuppressionsRepository(),
  ) {}

  /** `emailUnsubscribed: true` puts the new contacts' addresses on the
   *  account's suppression list. */
  add(
    count: number,
    overrides: Partial<FakeContact> & { emailUnsubscribed?: boolean } = {},
  ): FakeContact[] {
    const { emailUnsubscribed, ...fields } = overrides;
    const start = this.contacts.length;
    const added = Array.from({ length: count }, (_, i) => {
      const n = start + i + 1;
      return {
        id: `c-${String(n).padStart(5, "0")}`,
        name: `Pessoa ${n}`,
        email: `p${n}@x.com`,
        phone: null,
        accountId: "account-1",
        tags: [],
        ...fields,
      };
    });
    this.contacts.push(...added);
    if (emailUnsubscribed) {
      for (const contact of added) {
        if (contact.email) this.suppress(contact.accountId, contact.email);
      }
    }
    return added;
  }

  /** Synchronous, for the setup of a spec. */
  suppress(accountId: string, email: string): void {
    void this.suppressions.suppressInternal(
      accountId,
      email,
      "unsubscribed",
      null,
    );
  }

  remove(id: string): void {
    const at = this.contacts.findIndex((contact) => contact.id === id);
    if (at >= 0) this.contacts.splice(at, 1);
  }

  async find(
    accountId: string,
    selection: AudienceSelection,
    limit: number,
  ): Promise<AudienceContact[]> {
    const found = this.contacts
      .filter((contact) => contact.accountId === accountId)
      .filter((contact) => {
        if ("contactIds" in selection) {
          return selection.contactIds.includes(contact.id);
        }
        const term = selection.search?.toLowerCase();
        const text = `${contact.name} ${contact.email ?? ""}`.toLowerCase();
        const tags = selection.tagIds;
        const tookPart = (campaignId: string) =>
          this.participations.some(
            (p) => p.campaignId === campaignId && p.contactId === contact.id,
          );
        const { participated = [], notParticipated = [] } =
          selection.campaigns ?? {};
        return (
          participated.every(tookPart) &&
          !notParticipated.some(tookPart) &&
          (!term || text.includes(term)) &&
          (!tags ||
            (selection.tagMatch === "all"
              ? tags.every((tag) => contact.tags.includes(tag))
              : tags.some((tag) => contact.tags.includes(tag))))
        );
      })
      .slice(0, limit);
    const suppressed = await this.suppressions.findSuppressed(
      accountId,
      found.flatMap((contact) => (contact.email ? [contact.email] : [])),
    );
    return found.map(({ id, name, email, phone }) => ({
      id,
      name,
      email,
      phone,
      emailUnsubscribed: email !== null && suppressed.has(email.toLowerCase()),
    }));
  }
}
