import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import { contactNotFound } from "@modules/contacts/application/service/contact-errors";
import type { IContactsRepository } from "@modules/contacts/domain/repository/contacts-repository.interface";

/** Soft delete, final: its chats and deals go with it, what the person sends afterwards
 *  is dropped, and nothing brings it back (an import or a conversation a user
 *  starts makes a new contact). */
@injectable()
export class DeleteContactUseCase {
  constructor(
    @inject(DI_TOKENS.ContactsRepository)
    private readonly contacts: IContactsRepository,
  ) {}

  async execute(
    accountId: string,
    id: string,
    origin: ChangeOrigin,
  ): Promise<void> {
    if (!(await this.contacts.softDelete(accountId, id, origin))) {
      throw contactNotFound();
    }
  }
}
