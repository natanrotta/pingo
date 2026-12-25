import type {
  CreateCustomFieldTemplateRequestDTO,
  CustomFieldDTO,
  CustomFieldOptionDTO,
  CustomFieldTemplateDetailDTO,
  CustomFieldTemplateDTO,
  CustomFieldType,
  CustomFieldValue,
  CustomFieldValuesDTO,
  NewRecordCustomFieldsDTO,
  RecordCustomFieldDTO,
  RecordCustomFieldsDTO,
  SaveCustomFieldDTO,
  UpdateCustomFieldTemplateRequestDTO,
} from "@pingo/shared-types";

export type { CustomFieldType, CustomFieldValue };
export type CustomFieldOption = CustomFieldOptionDTO;
export type CustomField = CustomFieldDTO;
/** What an input is drawn from, on a record or not. */
export type ShownField = Omit<CustomField, "defaultValue">;
export type CustomFieldTemplate = CustomFieldTemplateDTO;
export type CustomFieldTemplateDetail = CustomFieldTemplateDetailDTO;
export type RecordCustomField = RecordCustomFieldDTO;
export type RecordCustomFields = RecordCustomFieldsDTO;
export type CustomFieldValues = CustomFieldValuesDTO;
export type NewRecordCustomFields = NewRecordCustomFieldsDTO;
export type SaveCustomFieldInput = SaveCustomFieldDTO;
export type CreateTemplateInput = CreateCustomFieldTemplateRequestDTO;
export type UpdateTemplateInput = UpdateCustomFieldTemplateRequestDTO;

/** What a template is linked to. */
export type RecordKind = "contact" | "deal";
