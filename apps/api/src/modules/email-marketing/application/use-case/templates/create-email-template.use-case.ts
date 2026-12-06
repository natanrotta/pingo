import { inject, injectable } from "tsyringe";
import type { EmailTemplateDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { CreateEmailTemplateDTO } from "@modules/email-marketing/application/dto/email-template.dto";
import type { IEmailTemplatesRepository } from "@modules/email-marketing/domain/repository/email-templates-repository.interface";
import { sanitizeEmailHtml } from "@modules/email-marketing/util/email-html-sanitizer";

export interface CreateEmailTemplateInput extends CreateEmailTemplateDTO {
  accountId: string;
}

/** The HTML is saved sanitized: what was taken out is gone. */
@injectable()
export class CreateEmailTemplateUseCase {
  constructor(
    @inject(DI_TOKENS.EmailTemplatesRepository)
    private readonly templates: IEmailTemplatesRepository,
  ) {}

  async execute({
    accountId,
    preheader,
    html,
    ...fields
  }: CreateEmailTemplateInput): Promise<EmailTemplateDTO> {
    const template = await this.templates.create(accountId, {
      ...fields,
      preheader: preheader ?? null,
      html: sanitizeEmailHtml(html),
    });
    return template.toJSON();
  }
}
