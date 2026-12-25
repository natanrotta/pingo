import type { ContactEmailDTO } from "@pingo/shared-types";
import { httpClient } from "@/core/http/httpClient";
import type {
  EmailCampaignCommand,
  EmailCampaignRepository,
} from "@/modules/email-marketing/domain/repositories/EmailCampaignRepository";
import type {
  CreateEmailCampaignInput,
  EmailAudiencePreview,
  EmailAudiencePreviewInput,
  EmailCampaign,
  EmailCampaignDetail,
  EmailCampaignStatus,
  EmailQuota,
  EmailRecipientPage,
  EmailRecipientQuery,
  UpdateEmailCampaignInput,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";

const BASE = "/email-marketing";
const CAMPAIGNS = `${BASE}/campaigns`;

export class HttpEmailCampaignRepository implements EmailCampaignRepository {
  quota(signal?: AbortSignal): Promise<EmailQuota> {
    return httpClient.get<never, EmailQuota>(`${BASE}/quota`, { signal });
  }

  list(status?: EmailCampaignStatus, signal?: AbortSignal): Promise<EmailCampaign[]> {
    return httpClient.get<never, EmailCampaign[]>(CAMPAIGNS, {
      params: status ? { status } : undefined,
      signal,
    });
  }

  getById(id: string, signal?: AbortSignal): Promise<EmailCampaignDetail> {
    return httpClient.get<never, EmailCampaignDetail>(`${CAMPAIGNS}/${id}`, {
      signal,
    });
  }

  create(input: CreateEmailCampaignInput): Promise<EmailCampaign> {
    return httpClient.post<CreateEmailCampaignInput, EmailCampaign>(
      CAMPAIGNS,
      input,
    );
  }

  update(id: string, input: UpdateEmailCampaignInput): Promise<EmailCampaign> {
    return httpClient.patch<UpdateEmailCampaignInput, EmailCampaign>(
      `${CAMPAIGNS}/${id}`,
      input,
    );
  }

  recipients(
    id: string,
    query: EmailRecipientQuery,
    signal?: AbortSignal,
  ): Promise<EmailRecipientPage> {
    return httpClient.get<never, EmailRecipientPage>(
      `${CAMPAIGNS}/${id}/recipients`,
      { params: query, signal },
    );
  }

  listByContact(
    contactId: string,
    signal?: AbortSignal,
  ): Promise<ContactEmailDTO[]> {
    return httpClient.get<never, ContactEmailDTO[]>(
      `/email-marketing/contacts/${contactId}/emails`,
      { signal },
    );
  }

  schedule(id: string, scheduledAt: string): Promise<EmailCampaign> {
    return httpClient.post<{ scheduledAt: string }, EmailCampaign>(
      `${CAMPAIGNS}/${id}/schedule`,
      { scheduledAt },
    );
  }

  run(id: string, command: EmailCampaignCommand): Promise<EmailCampaign> {
    return httpClient.post<never, EmailCampaign>(`${CAMPAIGNS}/${id}/${command}`);
  }

  preview(
    input: EmailAudiencePreviewInput,
    signal?: AbortSignal,
  ): Promise<EmailAudiencePreview> {
    return httpClient.post<EmailAudiencePreviewInput, EmailAudiencePreview>(
      `${CAMPAIGNS}/audience`,
      input,
      { signal },
    );
  }
}
