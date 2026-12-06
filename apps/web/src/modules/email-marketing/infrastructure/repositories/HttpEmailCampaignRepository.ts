import { httpClient } from "@/core/http/httpClient";
import type {
  EmailCampaignCommand,
  EmailCampaignRepository,
} from "@/modules/email-marketing/domain/repositories/EmailCampaignRepository";
import type {
  CreateEmailCampaignInput,
  EmailAbSplit,
  EmailAbTaken,
  EmailAbTest,
  EmailAudience,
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
const AB_TESTS = `${BASE}/ab-tests`;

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

  abTests(signal?: AbortSignal): Promise<EmailAbTest[]> {
    return httpClient.get<never, EmailAbTest[]>(AB_TESTS, { signal });
  }

  renameAbTest(id: string, name: string): Promise<void> {
    return httpClient.patch<{ name: string }, void>(`${AB_TESTS}/${id}`, { name });
  }

  splitAbTest(id: string, audience: EmailAudience): Promise<EmailAbSplit> {
    return httpClient.post<{ audience: EmailAudience }, EmailAbSplit>(
      `${AB_TESTS}/${id}/split`,
      { audience },
    );
  }

  abTaken(
    id: string,
    contactIds: string[],
    campaignId?: string,
    signal?: AbortSignal,
  ): Promise<EmailAbTaken> {
    return httpClient.post<
      { contactIds: string[]; campaignId?: string },
      EmailAbTaken
    >(
      `${AB_TESTS}/${id}/taken`,
      { contactIds, ...(campaignId ? { campaignId } : {}) },
      { signal },
    );
  }
}
