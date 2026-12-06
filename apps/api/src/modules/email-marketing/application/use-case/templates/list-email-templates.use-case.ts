import { inject, injectable } from "tsyringe";
import type { EmailTemplateDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEmailTemplatesRepository } from "@modules/email-marketing/domain/repository/email-templates-repository.interface";

/** The account's live templates, the most recently edited first. */
@injectable()
export class ListEmailTemplatesUseCase {
  constructor(
    @inject(DI_TOKENS.EmailTemplatesRepository)
    private readonly templates: IEmailTemplatesRepository,
  ) {}

  async execute(accountId: string): Promise<EmailTemplateDTO[]> {
    const templates = await this.templates.list(accountId);
    return templates.map((template) => template.toJSON());
  }
}
