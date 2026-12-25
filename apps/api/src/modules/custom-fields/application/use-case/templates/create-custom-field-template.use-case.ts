import { inject, injectable } from "tsyringe";
import type { CustomFieldTemplateDetailDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { CreateCustomFieldTemplateDTO } from "@modules/custom-fields/application/dto/custom-field.dto";
import { UNUSED } from "@modules/custom-fields/domain/entity/custom-field-template.entity";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import { planFields } from "@modules/custom-fields/domain/value-object/custom-field-plan";

export interface CreateCustomFieldTemplateInput extends CreateCustomFieldTemplateDTO {
  accountId: string;
}

@injectable()
export class CreateCustomFieldTemplateUseCase {
  constructor(
    @inject(DI_TOKENS.CustomFieldTemplatesRepository)
    private readonly templates: ICustomFieldTemplatesRepository,
  ) {}

  async execute({
    accountId,
    fields,
    ...data
  }: CreateCustomFieldTemplateInput): Promise<CustomFieldTemplateDetailDTO> {
    const plan = planFields([], fields);
    const template = await this.templates.create(accountId, data, plan);
    return template.toDetail(UNUSED);
  }
}
