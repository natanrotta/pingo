import { inject, injectable } from "tsyringe";
import type { CustomFieldTemplateDetailDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { CustomFieldRollouts } from "@modules/custom-fields/application/service/custom-field-rollouts";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import { customTemplateNotFound } from "@modules/custom-fields/domain/value-object/custom-field-errors";
import { GetCustomFieldTemplateUseCase } from "./get-custom-field-template.use-case";

/** The last version of a template to every record that has an earlier one: a
 *  job takes it, in turns. Asked for after a save, or again after a failure. */
@injectable()
export class StartCustomFieldRolloutUseCase {
  constructor(
    @inject(DI_TOKENS.CustomFieldTemplatesRepository)
    private readonly templates: ICustomFieldTemplatesRepository,
    @inject(CustomFieldRollouts)
    private readonly rollouts: CustomFieldRollouts,
    @inject(GetCustomFieldTemplateUseCase)
    private readonly getTemplate: GetCustomFieldTemplateUseCase,
  ) {}

  async execute(
    accountId: string,
    id: string,
  ): Promise<CustomFieldTemplateDetailDTO> {
    if (!(await this.templates.startRollout(accountId, id)))
      throw customTemplateNotFound();
    await this.rollouts.ask(accountId, id);
    return this.getTemplate.execute(accountId, id);
  }
}
