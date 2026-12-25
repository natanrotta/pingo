import { inject, injectable } from "tsyringe";
import type { CustomFieldTemplateDetailDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { UpdateCustomFieldTemplateDTO } from "@modules/custom-fields/application/dto/custom-field.dto";
import { CustomFieldRollouts } from "@modules/custom-fields/application/service/custom-field-rollouts";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import {
  customTemplateArchived,
  customTemplateChanged,
  customTemplateNotFound,
} from "@modules/custom-fields/domain/value-object/custom-field-errors";
import { planFields } from "@modules/custom-fields/domain/value-object/custom-field-plan";
import { GetCustomFieldTemplateUseCase } from "./get-custom-field-template.use-case";

export interface UpdateCustomFieldTemplateInput extends UpdateCustomFieldTemplateDTO {
  accountId: string;
  id: string;
}

/** The whole template at once, over what the user read. The records it is
 *  linked to keep the version they have, unless the user asked for this one to
 *  go to them, which a job does. */
@injectable()
export class UpdateCustomFieldTemplateUseCase {
  constructor(
    @inject(DI_TOKENS.CustomFieldTemplatesRepository)
    private readonly templates: ICustomFieldTemplatesRepository,
    @inject(CustomFieldRollouts)
    private readonly rollouts: CustomFieldRollouts,
    @inject(GetCustomFieldTemplateUseCase)
    private readonly getTemplate: GetCustomFieldTemplateUseCase,
  ) {}

  async execute({
    accountId,
    id,
    updatedAt,
    applyToLinked,
    fields,
    ...data
  }: UpdateCustomFieldTemplateInput): Promise<CustomFieldTemplateDetailDTO> {
    const [current] = await this.templates.findByIds(accountId, [id]);
    if (!current) throw customTemplateNotFound();
    // Before the plan: a field somebody else deleted would read as unknown.
    if (current.updatedAt.getTime() !== updatedAt.getTime())
      throw customTemplateChanged();
    if (current.isArchived) throw customTemplateArchived();
    const plan = planFields(current.allFields, fields);
    const saved = await this.templates.update(accountId, id, updatedAt, {
      data,
      plan,
      isNewVersion: !current.hasStructure({ ...data, fields: plan.fields }),
      isRollout: applyToLinked,
    });
    if (!saved) throw customTemplateNotFound();
    if (!applyToLinked)
      return saved.toDetail(await this.templates.usage(accountId, id));
    await this.rollouts.ask(accountId, id);
    return this.getTemplate.execute(accountId, id);
  }
}
