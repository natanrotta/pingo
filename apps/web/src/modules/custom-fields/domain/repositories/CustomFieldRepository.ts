import type {
  CreateTemplateInput,
  CustomFieldTemplate,
  CustomFieldTemplateDetail,
  CustomFieldValues,
  RecordCustomFields,
  RecordKind,
  UpdateTemplateInput,
} from "@/modules/custom-fields/domain/entities/CustomField";

export interface CustomFieldRepository {
  /** Every template of the account, by name. */
  listTemplates(signal?: AbortSignal): Promise<CustomFieldTemplate[]>;
  /** One, with how much it is used. */
  getTemplate(
    id: string,
    signal?: AbortSignal,
  ): Promise<CustomFieldTemplateDetail>;
  createTemplate(
    input: CreateTemplateInput,
  ): Promise<CustomFieldTemplateDetail>;
  updateTemplate(
    id: string,
    input: UpdateTemplateInput,
  ): Promise<CustomFieldTemplateDetail>;
  deleteTemplate(id: string): Promise<void>;

  /** The templates of a contact or a deal, with its answers. Every write
   *  answers with the same. */
  getRecord(
    kind: RecordKind,
    recordId: string,
    signal?: AbortSignal,
  ): Promise<RecordCustomFields>;
  linkTemplate(
    kind: RecordKind,
    recordId: string,
    templateId: string,
  ): Promise<RecordCustomFields>;
  unlinkTemplate(
    kind: RecordKind,
    recordId: string,
    templateId: string,
  ): Promise<RecordCustomFields>;
  saveValues(
    kind: RecordKind,
    recordId: string,
    values: CustomFieldValues,
  ): Promise<RecordCustomFields>;
}
