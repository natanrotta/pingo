import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import { customTemplateNotFound } from "@modules/custom-fields/domain/value-object/custom-field-errors";

@injectable()
export class DeleteCustomFieldTemplateUseCase {
  constructor(
    @inject(DI_TOKENS.CustomFieldTemplatesRepository)
    private readonly templates: ICustomFieldTemplatesRepository,
  ) {}

  async execute(accountId: string, id: string): Promise<void> {
    if (!(await this.templates.delete(accountId, id)))
      throw customTemplateNotFound();
  }
}
