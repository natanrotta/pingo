import { inject, injectable } from "tsyringe";
import type { ContactDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { CreateContactDTO } from "@modules/contacts/application/dto/contact.dto";
import { contactNeedsEmailOrPhone } from "@modules/contacts/application/service/contact-errors";
import {
  assertAccountTags,
  readPhone,
} from "@modules/contacts/application/service/contact-input";
import { readNewRecordFields } from "@modules/custom-fields/application/service/new-record-fields";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import type { IContactsRepository } from "@modules/contacts/domain/repository/contacts-repository.interface";
import type { ITagsRepository } from "@modules/contacts/domain/repository/tags-repository.interface";

export interface CreateContactInput extends CreateContactDTO {
  accountId: string;
  origin: ChangeOrigin;
}

/** A contact typed in the dashboard. It needs a way to be reached: an e-mail
 *  or a phone. */
@injectable()
export class CreateContactUseCase {
  constructor(
    @inject(DI_TOKENS.ContactsRepository)
    private readonly contacts: IContactsRepository,
    @inject(DI_TOKENS.TagsRepository)
    private readonly tags: ITagsRepository,
    @inject(DI_TOKENS.CustomFieldTemplatesRepository)
    private readonly templates: ICustomFieldTemplatesRepository,
  ) {}

  async execute({
    accountId,
    name,
    email,
    phone,
    tagIds = [],
    customFields,
    origin,
  }: CreateContactInput): Promise<ContactDTO> {
    if (!email && !phone) throw contactNeedsEmailOrPhone();
    const read = phone ? readPhone(phone) : null;
    await assertAccountTags(this.tags, accountId, tagIds);
    const fields =
      customFields &&
      (await readNewRecordFields(this.templates, accountId, customFields));
    const contact = await this.contacts.create({
      accountId,
      name,
      nameSource: "USER",
      email: email ?? null,
      phone: read,
      tagIds,
      source: "MANUAL",
      customFields: fields,
      origin,
    });
    return contact.toJSON();
  }
}
