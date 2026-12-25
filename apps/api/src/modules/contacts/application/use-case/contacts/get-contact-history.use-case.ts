import { inject, injectable } from "tsyringe";
import {
  type AccountEventKind,
  accountEventKind,
  type AccountEventType,
  type AccountHistoryDTO,
  type DeviceType,
  HISTORY_EVENT_TYPES,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAccountEventsRepository } from "@modules/activity/domain/repository/account-events-repository.interface";
import { historyLimit } from "@modules/activity/domain/value-object/history-limit";
import { contactNotFound } from "@modules/contacts/application/service/contact-errors";
import type { IContactsRepository } from "@modules/contacts/domain/repository/contacts-repository.interface";

export interface GetContactHistoryInput {
  accountId: string;
  contactId: string;
  /** What the reader may see: a deal's line shows a deal. */
  types: readonly AccountEventType[];
  /** The channels whose chats it may see. */
  channels: readonly DeviceType[];
  kind?: AccountEventKind | undefined;
  limit?: number | undefined;
}

/** What happened to a contact, its deals, its chats and what agents asked for
 *  about it, the newest first. Its messages are read in the chats. */
@injectable()
export class GetContactHistoryUseCase {
  constructor(
    @inject(DI_TOKENS.ContactsRepository)
    private readonly contacts: IContactsRepository,
    @inject(DI_TOKENS.AccountEventsRepository)
    private readonly events: IAccountEventsRepository,
  ) {}

  async execute({
    accountId,
    contactId,
    types,
    channels,
    kind,
    limit,
  }: GetContactHistoryInput): Promise<AccountHistoryDTO> {
    if (!(await this.contacts.findById(accountId, contactId)))
      throw contactNotFound();
    const events = await this.events.listByContact(accountId, contactId, {
      types: HISTORY_EVENT_TYPES.filter(
        (type) =>
          types.includes(type) && (!kind || accountEventKind(type) === kind),
      ),
      channels,
      limit: historyLimit(limit),
    });
    return { events: events.map((event) => event.toJSON()) };
  }
}
