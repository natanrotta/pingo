import { inject, injectable } from "tsyringe";
import type { CustomFieldTemplateDetailDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import { customTemplateNotFound } from "@modules/custom-fields/domain/value-object/custom-field-errors";
import { GetCustomFieldTemplateUseCase } from "./get-custom-field-template.use-case";

/** Takes a template out of use, or back: it is linked to nothing new, and the
 *  records that have it stop showing it. Nothing they answered is lost: it is
 *  back with the template. */
@injectable()
export class ArchiveCustomFieldTemplateUseCase {
  constructor(
    @inject(DI_TOKENS.CustomFieldTemplatesRepository)
    private readonly templates: ICustomFieldTemplatesRepository,
    @inject(GetCustomFieldTemplateUseCase)
    private readonly getTemplate: GetCustomFieldTemplateUseCase,
  ) {}

  async execute(
    accountId: string,
    id: string,
    isArchived: boolean,
  ): Promise<CustomFieldTemplateDetailDTO> {
    if (!(await this.templates.setArchived(accountId, id, isArchived)))
      throw customTemplateNotFound();
    return this.getTemplate.execute(accountId, id);
  }
}
