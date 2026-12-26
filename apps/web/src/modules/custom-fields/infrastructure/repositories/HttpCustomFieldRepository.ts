import type { BulkOperationDTO } from "@pingo/shared-types";
import type { SaveCustomFieldValuesRequestDTO } from "@pingo/shared-types";
import { httpClient } from "@/core/http/httpClient";
import type {
  CreateTemplateInput,
  CustomFieldTemplate,
  CustomFieldTemplateDetail,
  CustomFieldValues,
  RecordCustomFields,
  RecordKind,
  UpdateTemplateInput,
} from "@/modules/custom-fields/domain/entities/CustomField";
import type { CustomFieldRepository } from "@/modules/custom-fields/domain/repositories/CustomFieldRepository";

const TEMPLATES = "/custom-fields/templates";

const recordPath = (kind: RecordKind, id: string): string =>
  kind === "contact"
    ? `/contacts/${id}/custom-fields`
    : `/pipeline/deals/${id}/custom-fields`;

export class HttpCustomFieldRepository implements CustomFieldRepository {
  bulkTemplate(
    kind: RecordKind,
    templateId: string,
    action: "link" | "unlink",
    ids: string[],
  ): Promise<BulkOperationDTO> {
    const data = { action, ids };
    return httpClient.post<typeof data, BulkOperationDTO>(
      `${TEMPLATES}/${templateId}/${kind}s`,
      data,
    );
  }

  listTemplates(signal?: AbortSignal): Promise<CustomFieldTemplate[]> {
    return httpClient.get<never, CustomFieldTemplate[]>(TEMPLATES, { signal });
  }

  getTemplate(
    id: string,
    signal?: AbortSignal,
  ): Promise<CustomFieldTemplateDetail> {
    return httpClient.get<never, CustomFieldTemplateDetail>(
      `${TEMPLATES}/${id}`,
      { signal },
    );
  }

  createTemplate(
    input: CreateTemplateInput,
  ): Promise<CustomFieldTemplateDetail> {
    return httpClient.post<CreateTemplateInput, CustomFieldTemplateDetail>(
      TEMPLATES,
      input,
    );
  }

  updateTemplate(
    id: string,
    input: UpdateTemplateInput,
  ): Promise<CustomFieldTemplateDetail> {
    return httpClient.put<UpdateTemplateInput, CustomFieldTemplateDetail>(
      `${TEMPLATES}/${id}`,
      input,
    );
  }

  deleteTemplate(id: string): Promise<void> {
    return httpClient.delete<never, void>(`${TEMPLATES}/${id}`);
  }

  archiveTemplate(
    id: string,
    isArchived: boolean,
  ): Promise<CustomFieldTemplateDetail> {
    return httpClient.post<never, CustomFieldTemplateDetail>(
      `${TEMPLATES}/${id}/${isArchived ? "archive" : "unarchive"}`,
    );
  }

  applyTemplate(id: string): Promise<CustomFieldTemplateDetail> {
    return httpClient.post<never, CustomFieldTemplateDetail>(
      `${TEMPLATES}/${id}/apply`,
    );
  }

  getRecord(
    kind: RecordKind,
    recordId: string,
    signal?: AbortSignal,
  ): Promise<RecordCustomFields> {
    return httpClient.get<never, RecordCustomFields>(
      recordPath(kind, recordId),
      { signal },
    );
  }

  linkTemplate(
    kind: RecordKind,
    recordId: string,
    templateId: string,
  ): Promise<RecordCustomFields> {
    return httpClient.put<never, RecordCustomFields>(
      `${recordPath(kind, recordId)}/templates/${templateId}`,
    );
  }

  unlinkTemplate(
    kind: RecordKind,
    recordId: string,
    templateId: string,
  ): Promise<RecordCustomFields> {
    return httpClient.delete<never, RecordCustomFields>(
      `${recordPath(kind, recordId)}/templates/${templateId}`,
    );
  }

  upgradeTemplate(
    kind: RecordKind,
    recordId: string,
    templateId: string,
  ): Promise<RecordCustomFields> {
    return httpClient.put<never, RecordCustomFields>(
      `${recordPath(kind, recordId)}/templates/${templateId}/version`,
    );
  }

  hideField(
    kind: RecordKind,
    recordId: string,
    templateId: string,
    fieldId: string,
  ): Promise<RecordCustomFields> {
    return httpClient.delete<never, RecordCustomFields>(
      `${recordPath(kind, recordId)}/templates/${templateId}/fields/${fieldId}`,
    );
  }

  saveValues(
    kind: RecordKind,
    recordId: string,
    values: CustomFieldValues,
  ): Promise<RecordCustomFields> {
    return httpClient.put<SaveCustomFieldValuesRequestDTO, RecordCustomFields>(
      `${recordPath(kind, recordId)}/values`,
      { values },
    );
  }
}
