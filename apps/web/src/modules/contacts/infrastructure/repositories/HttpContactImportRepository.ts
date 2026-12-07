import type {
  StartContactImportRequestDTO,
} from "@pingo/shared-types";
import { httpClient } from "@/core/http/httpClient";
import type {
  ContactImportRepository,
  ContactImportUploadOptions,
} from "@/modules/contacts/domain/repositories/ContactImportRepository";
import type {
  ContactImport,
  ContactImportMapping,
  ContactImportPage,
  ContactImportPreview,
} from "@/modules/contacts/domain/entities/ContactImport";

const BASE = "/contacts/imports";

export class HttpContactImportRepository implements ContactImportRepository {
  upload(
    file: File,
    { onProgress }: ContactImportUploadOptions,
  ): Promise<ContactImportPreview> {
    const body = new FormData();
    body.append("file", file);
    return httpClient.post<FormData, ContactImportPreview>(BASE, body, {
      // Up to 5 MB on a slow line: only the person decides it took too long.
      timeout: 0,
      onUploadProgress: ({ progress }) => onProgress(progress ?? 0),
    });
  }

  start(id: string, mapping: ContactImportMapping): Promise<ContactImport> {
    return httpClient.post<StartContactImportRequestDTO, ContactImport>(
      `${BASE}/${id}/start`,
      { mapping },
    );
  }

  cancel(id: string): Promise<ContactImport | null> {
    return httpClient.post<never, ContactImport | null>(
      `${BASE}/${id}/cancel`,
    );
  }

  remove(id: string): Promise<void> {
    return httpClient.delete<never, void>(`${BASE}/${id}`);
  }

  active(signal?: AbortSignal): Promise<ContactImport | null> {
    return httpClient.get<never, ContactImport | null>(`${BASE}/active`, {
      signal,
    });
  }

  get(id: string, signal?: AbortSignal): Promise<ContactImport> {
    return httpClient.get<never, ContactImport>(`${BASE}/${id}`, { signal });
  }

  list(
    query: { cursor?: string; limit: number },
    signal?: AbortSignal,
  ): Promise<ContactImportPage> {
    return httpClient.get<never, ContactImportPage>(BASE, {
      params: query,
      signal,
    });
  }
}
