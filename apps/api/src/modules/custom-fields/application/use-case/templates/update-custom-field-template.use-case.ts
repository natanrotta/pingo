import { inject, injectable } from "tsyringe";
import type { CustomFieldTemplateDetailDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { UpdateCustomFieldTemplateDTO } from "@modules/custom-fields/application/dto/custom-field.dto";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import {
  customTemplateChanged,
  customTemplateNotFound,
} from "@modules/custom-fields/domain/value-object/custom-field-errors";
import { planFields } from "@modules/custom-fields/domain/value-object/custom-field-plan";

export interface UpdateCustomFieldTemplateInput extends UpdateCustomFieldTemplateDTO {
  accountId: string;
  id: string;
}

/** The whole template at once, over the version the user read. */
@injectable()
export class UpdateCustomFieldTemplateUseCase {
  constructor(
    @inject(DI_TOKENS.CustomFieldTemplatesRepository)
    private readonly templates: ICustomFieldTemplatesRepository,
  ) {}

  async execute({
    accountId,
    id,
    updatedAt,
    fields,
    ...data
  }: UpdateCustomFieldTemplateInput): Promise<CustomFieldTemplateDetailDTO> {
    const [current] = await this.templates.findByIds(accountId, [id]);
    if (!current) throw customTemplateNotFound();
    // Before the plan: a field somebody else deleted would read as unknown.
    if (current.updatedAt.getTime() !== updatedAt.getTime())
      throw customTemplateChanged();
    const plan = planFields(current.allFields, fields);
    const saved = await this.templates.update(
      accountId,
      id,
      updatedAt,
      data,
      plan,
    );
    if (!saved) throw customTemplateNotFound();
    return saved.toDetail(await this.templates.usage(accountId, id));
  }
}
