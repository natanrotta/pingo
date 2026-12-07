import { inject, injectable } from "tsyringe";
import type { ContactImportPageDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ListContactImportsDTO } from "@modules/contacts/application/dto/contact-import.dto";
import type { IContactImportsRepository } from "@modules/contacts/domain/repository/contact-imports-repository.interface";
import { decodeCursor, encodeCursor } from "@shared/util/page-cursor";

export interface ListContactImportsInput extends ListContactImportsDTO {
  accountId: string;
}

/** The history: the imports that started, the most recent first, a page at
 *  a time. */
@injectable()
export class ListContactImportsUseCase {
  constructor(
    @inject(DI_TOKENS.ContactImportsRepository)
    private readonly imports: IContactImportsRepository,
  ) {}

  async execute({
    accountId,
    cursor,
    limit,
  }: ListContactImportsInput): Promise<ContactImportPageDTO> {
    const page = await this.imports.page(accountId, {
      after: cursor ? decodeCursor(cursor) : undefined,
      limit,
    });
    return {
      imports: page.imports.map((item) => item.toJSON()),
      nextCursor: page.next ? encodeCursor(page.next) : null,
    };
  }
}
