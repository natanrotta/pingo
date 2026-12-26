import type { BulkOperationDTO } from "@pingo/shared-types";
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
  bulkTemplate(
    kind: RecordKind,
    templateId: string,
    action: "link" | "unlink",
    ids: string[],
  ): Promise<BulkOperationDTO>;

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
  /** For good, with everything answered to it, which goes in the background. */
  deleteTemplate(id: string): Promise<void>;
  /** Out of use and off every record, or back with what they answered. */
  archiveTemplate(
    id: string,
    isArchived: boolean,
  ): Promise<CustomFieldTemplateDetail>;
  /** Its last version to every record that has an earlier one, in the
   *  background. */
  applyTemplate(id: string): Promise<CustomFieldTemplateDetail>;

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
  /** To the last version of the template. */
  upgradeTemplate(
    kind: RecordKind,
    recordId: string,
    templateId: string,
  ): Promise<RecordCustomFields>;
  /** Takes one field out of this record. */
  hideField(
    kind: RecordKind,
    recordId: string,
    templateId: string,
    fieldId: string,
  ): Promise<RecordCustomFields>;
  saveValues(
    kind: RecordKind,
    recordId: string,
    values: CustomFieldValues,
  ): Promise<RecordCustomFields>;
}
