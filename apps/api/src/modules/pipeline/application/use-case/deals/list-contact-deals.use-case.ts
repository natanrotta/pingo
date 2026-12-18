import { cursorScope, checkCursorScope } from "@shared/util/page-cursor";
import { inject, injectable } from "tsyringe";
import type { ContactDealDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import {
  CONTACT_DEAL_PAGE_SIZE,
  type ContactDealPageDTO,
} from "@pingo/shared-types";

export const CONTACT_DEALS_DEFAULT_LIMIT = CONTACT_DEAL_PAGE_SIZE;
export const CONTACT_DEALS_MAX_LIMIT = 50;

export interface ListContactDealsInput {
  accountId: string;
  contactId: string;
  limit?: number;
  before?: { at: Date; id: string; scope: string };
}

export type ContactDeal = ContactDealDTO;

@injectable()
export class ListContactDealsUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository) private readonly deals: IDealsRepository,
  ) {}

  async page(input: ListContactDealsInput): Promise<ContactDealPageDTO> {
    const scope = cursorScope(
      "contact-deals",
      input.accountId,
      input.contactId,
    );
    if (input.before) checkCursorScope(scope, input.before.scope);
    const limit = Math.min(
      Math.max(input.limit ?? CONTACT_DEAL_PAGE_SIZE, 1),
      CONTACT_DEALS_MAX_LIMIT,
    );
    const rows = await this.deals.listByContact(
      input.accountId,
      input.contactId,
      limit + 1,
      input.before,
    );
    const deals = rows.slice(0, limit);
    const last = deals.at(-1);
    return {
      deals,
      nextCursor:
        rows.length > limit && last
          ? Buffer.from(
              JSON.stringify([last.createdAt, last.id, scope]),
            ).toString("base64url")
          : null,
    };
  }

  async execute(input: ListContactDealsInput): Promise<ContactDeal[]> {
    return (await this.page(input)).deals;
  }
}
