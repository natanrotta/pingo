import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { ICustomFieldErasureQueue } from "@modules/custom-fields/domain/provider/custom-field-erasure-queue.interface";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import { customTemplateNotFound } from "@modules/custom-fields/domain/value-object/custom-field-errors";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** The template leaves every record at once, for good; a job then erases what
 *  they answered. */
@injectable()
export class DeleteCustomFieldTemplateUseCase {
  constructor(
    @inject(DI_TOKENS.CustomFieldTemplatesRepository)
    private readonly templates: ICustomFieldTemplatesRepository,
    @inject(DI_TOKENS.CustomFieldErasureQueue)
    private readonly erasures: ICustomFieldErasureQueue,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(accountId: string, id: string): Promise<void> {
    if (!(await this.templates.delete(accountId, id)))
      throw customTemplateNotFound();
    try {
      await this.erasures.run(accountId, id);
    } catch (error) {
      // It is deleted all the same: the next start of the process asks again.
      this.logger.error(
        {
          service: "custom-field-erasure",
          templateId: id,
          error: error instanceof Error ? error.name : "unknown",
        },
        "the erasure of a deleted template was not asked for",
      );
    }
  }
}
