import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IContactsRepository } from "@modules/contacts/domain/repository/contacts-repository.interface";
import type {
  AudienceContact,
  AudienceSelection,
  IEmailAudience,
} from "@modules/email-marketing/domain/provider/email-audience.interface";
import type { IEmailSuppressionsRepository } from "@modules/email-marketing/domain/repository/email-suppressions-repository.interface";

/** The audience, read through the contacts module's own repository (its
 *  filters, the same as the contacts list's), and checked against the
 *  account's suppression list by the contact's current address. */
@injectable()
export class ContactsEmailAudience implements IEmailAudience {
  constructor(
    @inject(DI_TOKENS.ContactsRepository)
    private readonly contacts: IContactsRepository,
    @inject(DI_TOKENS.EmailSuppressionsRepository)
    private readonly suppressions: IEmailSuppressionsRepository,
  ) {}

  async find(
    accountId: string,
    selection: AudienceSelection,
    limit: number,
  ): Promise<AudienceContact[]> {
    if ("contactIds" in selection && selection.contactIds.length === 0) {
      return [];
    }
    const found = await this.contacts.findAudience(accountId, selection, limit);
    const emails = found.flatMap((contact) =>
      contact.email ? [contact.email] : [],
    );
    const suppressed =
      emails.length > 0
        ? await this.suppressions.findSuppressed(accountId, emails)
        : new Set<string>();
    return found.map((contact) => ({
      ...contact,
      emailUnsubscribed:
        contact.email !== null && suppressed.has(contact.email.toLowerCase()),
    }));
  }
}
