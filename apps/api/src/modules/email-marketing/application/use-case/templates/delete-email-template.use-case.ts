import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { emailTemplateNotFound } from "@modules/email-marketing/application/service/email-errors";
import type { IEmailTemplatesRepository } from "@modules/email-marketing/domain/repository/email-templates-repository.interface";

/** Soft: the template is never read again. */
@injectable()
export class DeleteEmailTemplateUseCase {
  constructor(
    @inject(DI_TOKENS.EmailTemplatesRepository)
    private readonly templates: IEmailTemplatesRepository,
  ) {}

  async execute(accountId: string, id: string): Promise<void> {
    if (!(await this.templates.softDelete(accountId, id))) {
      throw emailTemplateNotFound();
    }
  }
}
