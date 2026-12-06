import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { EMAIL_RECIPIENT_ENGAGEMENTS } from "@pingo/shared-types";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import type { EmailCampaignCommand } from "@/modules/email-marketing/domain/repositories/EmailCampaignRepository";
import type {
  CreateEmailCampaignInput,
  EmailAudience,
  EmailAudiencePreviewInput,
  EmailCampaignStatus,
  EmailRecipientEngagement,
  EmailRecipientStatus,
  UpdateEmailCampaignInput,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { isCampaignLive } from "@/modules/email-marketing/presentation/utils/campaignMetrics";

/** A campaign being sent moves every minute (the loop's round). */
const LIVE_MS = 30_000;
/** A campaign's page while its numbers move (sent, or an event lately). */
const DETAIL_LIVE_MS = 15_000;
const RECIPIENTS_PAGE = 50;

export function useEmailQuota() {
  return useQuery({
    queryKey: queryKeys.emailMarketing.quota(),
    queryFn: ({ signal }) => repositories.emailCampaigns.quota(signal),
    refetchInterval: LIVE_MS,
  });
}

/** The account's campaigns, the newest first; read again while one is
 *  being sent. */
export function useEmailCampaigns(status: EmailCampaignStatus | null) {
  return useQuery({
    queryKey: queryKeys.emailMarketing.campaignList(status),
    queryFn: ({ signal }) =>
      repositories.emailCampaigns.list(status ?? undefined, signal),
    placeholderData: keepPreviousData,
    refetchInterval: (query) =>
      query.state.data?.some((c) => c.status === "SENDING") ? LIVE_MS : false,
  });
}

export function useEmailCampaign(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.emailMarketing.campaign(id ?? ""),
    queryFn: ({ signal }) =>
      repositories.emailCampaigns.getById(id as string, signal),
    enabled: Boolean(id),
    refetchInterval: (query) =>
      query.state.data && isCampaignLive(query.state.data)
        ? DETAIL_LIVE_MS
        : false,
  });
}

/** What the recipients are filtered by: a status, or who opened / clicked. */
export type EmailRecipientFilter = EmailRecipientStatus | EmailRecipientEngagement;

const isEngagement = (
  filter: EmailRecipientFilter,
): filter is EmailRecipientEngagement =>
  (EMAIL_RECIPIENT_ENGAGEMENTS as readonly string[]).includes(filter);

/** A campaign's recipients, a page at a time (by id). */
export function useEmailRecipients(
  id: string,
  filter: EmailRecipientFilter | null,
) {
  return useInfiniteQuery({
    queryKey: queryKeys.emailMarketing.recipients(id, filter),
    queryFn: ({ pageParam, signal }) =>
      repositories.emailCampaigns.recipients(
        id,
        {
          limit: RECIPIENTS_PAGE,
          ...(filter
            ? isEngagement(filter)
              ? { engaged: filter }
              : { status: filter }
            : {}),
          ...(pageParam ? { cursor: pageParam } : {}),
        },
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    placeholderData: keepPreviousData,
  });
}

/** Who an audience reaches, for the review of the wizard. */
export function useEmailAudiencePreview(
  input: EmailAudiencePreviewInput,
  enabled: boolean,
) {
  return useQuery({
    queryKey: queryKeys.emailMarketing.audience(input),
    queryFn: ({ signal }) => repositories.emailCampaigns.preview(input, signal),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useEmailAbTests(enabled = true) {
  return useQuery({
    queryKey: queryKeys.emailMarketing.abTests(),
    queryFn: ({ signal }) => repositories.emailCampaigns.abTests(signal),
    enabled,
  });
}

/** Which contacts of a page another variation of the test has. */
export function useEmailAbTaken(
  abTestId: string | null,
  contactIds: readonly string[],
  campaignId: string | null,
) {
  return useQuery({
    queryKey: queryKeys.emailMarketing.abTaken(
      abTestId ?? "",
      contactIds,
      campaignId,
    ),
    queryFn: ({ signal }) =>
      repositories.emailCampaigns.abTaken(
        abTestId as string,
        [...contactIds],
        campaignId ?? undefined,
        signal,
      ),
    enabled: Boolean(abTestId) && contactIds.length > 0,
    placeholderData: keepPreviousData,
  });
}

/** Every list, count and the quota move with a campaign. */
function useRefreshCampaigns() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.emailMarketing.campaigns(),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.emailMarketing.abTests(),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.emailMarketing.quota(),
      }),
      // "em N campanhas" on the templates.
      queryClient.invalidateQueries({
        queryKey: queryKeys.emailMarketing.templates(),
        exact: true,
      }),
    ]);
}

/** No `onError`: the wizard says a conflict of a test in place, anything
 *  else in a toast. */
export function useCreateEmailCampaign() {
  const refresh = useRefreshCampaigns();
  return useMutation({
    mutationFn: (input: CreateEmailCampaignInput) =>
      repositories.emailCampaigns.create(input),
    onSuccess: refresh,
  });
}

export function useUpdateEmailCampaign() {
  const refresh = useRefreshCampaigns();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateEmailCampaignInput }) =>
      repositories.emailCampaigns.update(id, input),
    onSuccess: refresh,
  });
}

export function useScheduleEmailCampaign() {
  const refresh = useRefreshCampaigns();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: ({ id, scheduledAt }: { id: string; scheduledAt: string }) =>
      repositories.emailCampaigns.schedule(id, scheduledAt),
    onSuccess: refresh,
    onError: (error) => handleError(error),
  });
}

/** Start, send now, cancel the schedule, pause, resume, cancel. */
export function useEmailCampaignCommand() {
  const refresh = useRefreshCampaigns();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: ({ id, command }: { id: string; command: EmailCampaignCommand }) =>
      repositories.emailCampaigns.run(id, command),
    onSuccess: refresh,
    onError: (error) => handleError(error),
  });
}

export function useSplitEmailAbTest() {
  const refresh = useRefreshCampaigns();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: ({ id, audience }: { id: string; audience: EmailAudience }) =>
      repositories.emailCampaigns.splitAbTest(id, audience),
    onSuccess: refresh,
    onError: (error) => handleError(error),
  });
}
