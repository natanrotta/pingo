import { inject, injectable } from "tsyringe";
import type { CustomFieldTemplateDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";

@injectable()
export class ListCustomFieldTemplatesUseCase {
  constructor(
    @inject(DI_TOKENS.CustomFieldTemplatesRepository)
    private readonly templates: ICustomFieldTemplatesRepository,
  ) {}

  async execute(accountId: string): Promise<CustomFieldTemplateDTO[]> {
    const templates = await this.templates.list(accountId);
    return templates.map((template) => template.toJSON());
  }
}
