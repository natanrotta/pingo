import { inject, injectable } from "tsyringe";
import type { EmailTemplateDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { emailTemplateNotFound } from "@modules/email-marketing/application/service/email-errors";
import type { IEmailTemplatesRepository } from "@modules/email-marketing/domain/repository/email-templates-repository.interface";

@injectable()
export class GetEmailTemplateUseCase {
  constructor(
    @inject(DI_TOKENS.EmailTemplatesRepository)
    private readonly templates: IEmailTemplatesRepository,
  ) {}

  async execute(accountId: string, id: string): Promise<EmailTemplateDTO> {
    const template = await this.templates.findById(accountId, id);
    if (!template) throw emailTemplateNotFound();
    return template.toJSON();
  }
}
