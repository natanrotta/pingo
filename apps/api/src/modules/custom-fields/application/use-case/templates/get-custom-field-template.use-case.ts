import { inject, injectable } from "tsyringe";
import type { CustomFieldTemplateDetailDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import { customTemplateNotFound } from "@modules/custom-fields/domain/value-object/custom-field-errors";

/** A template to edit: with how much it is used. */
@injectable()
export class GetCustomFieldTemplateUseCase {
  constructor(
    @inject(DI_TOKENS.CustomFieldTemplatesRepository)
    private readonly templates: ICustomFieldTemplatesRepository,
  ) {}

  async execute(
    accountId: string,
    id: string,
  ): Promise<CustomFieldTemplateDetailDTO> {
    const [template] = await this.templates.findByIds(accountId, [id]);
    if (!template) throw customTemplateNotFound();
    return template.toDetail(await this.templates.usage(accountId, id));
  }
}
