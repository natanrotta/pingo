import { useEffect, useMemo } from "react";
import {
  keepPreviousData,
  type InfiniteData,
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { EMAIL_RECIPIENT_EVENT_TYPES } from "@pingo/shared-types";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import { useLiveEvents } from "@/shared/hooks/useLiveEvents";
import type { EmailCampaignCommand } from "@/modules/email-marketing/domain/repositories/EmailCampaignRepository";
import type {
  CreateEmailCampaignInput,
  EmailAudiencePreviewInput,
  EmailRecipientEventType,
  EmailRecipientPage,
  EmailRecipientStatus,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { createKeyedThrottle } from "@/modules/email-marketing/presentation/utils/liveThrottle";

const RECIPIENTS_PAGE = 50;
/** At most one read of each list, detail or quota per this long while a
 *  campaign is being sent (a statement a recipient). */
export const LIVE_REFETCH_MS = 2000;
/** Where "recipients" sits in a recipients key, the campaign's id after it. */
const RECIPIENTS_KEY_AT = queryKeys.emailMarketing.campaignRecipients("").length - 2;

export function useEmailQuota() {
  return useQuery({
    queryKey: queryKeys.emailMarketing.quota(),
    queryFn: ({ signal }) => repositories.emailCampaigns.quota(signal),
  });
}

/** The account's campaigns, the newest first. The screen narrows them. */
export function useEmailCampaigns() {
  return useQuery({
    queryKey: queryKeys.emailMarketing.campaignList(null),
    queryFn: ({ signal }) => repositories.emailCampaigns.list(undefined, signal),
  });
}

export function useEmailCampaign(id: string | null) {
  return useQuery({
    queryKey: queryKeys.emailMarketing.campaign(id ?? ""),
    queryFn: ({ signal }) =>
      repositories.emailCampaigns.getById(id as string, signal),
    enabled: Boolean(id),
  });
}

/**
 * Keeps the campaigns, the open campaign, its recipients and the quota up to
 * date from the live stream (`email_campaign.updated`), each read again at
 * most once per `LIVE_REFETCH_MS`. While the stream is down, the provider's
 * fallback (`onResync`) reads them all again.
 */
export function useEmailCampaignsLive() {
  const queryClient = useQueryClient();
  const throttle = useMemo(
    () =>
      createKeyedThrottle(LIVE_REFETCH_MS, (key) => {
        const [kind, id = ""] = key.split(":");
        if (kind === "list") {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.emailMarketing.campaignList(null),
          });
          // The contacts' filter by campaign lists the started ones.
          void queryClient.invalidateQueries({
            queryKey: queryKeys.contacts.campaignOptions(),
          });
        } else if (kind === "quota") {
          void queryClient.invalidateQueries({ queryKey: queryKeys.emailMarketing.quota() });
        } else if (kind === "detail") {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.emailMarketing.campaign(id),
          });
        } else {
          refreshRecipients(queryClient, id);
        }
      }),
    [queryClient],
  );
  useEffect(() => () => throttle.cancel(), [throttle]);

  useLiveEvents({
    onEvent: (event) => {
      if (event.type !== "email_campaign.updated" || !event.campaignId) return;
      throttle.call("list");
      throttle.call("quota");
      throttle.call(`detail:${event.campaignId}`);
      throttle.call(`recipients:${event.campaignId}`);
    },
    onResync: () => {
      const recipientsOf = (key: readonly unknown[]) =>
        key[RECIPIENTS_KEY_AT] === "recipients" ? (key[RECIPIENTS_KEY_AT + 1] as string) : null;
      void queryClient.invalidateQueries({
        queryKey: queryKeys.emailMarketing.campaigns(),
        predicate: (query) => recipientsOf(query.queryKey) === null,
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.emailMarketing.quota() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.contacts.campaignOptions() });
      const ids = new Set(
        queryClient
          .getQueryCache()
          .findAll({ queryKey: queryKeys.emailMarketing.campaigns() })
          .map((query) => recipientsOf(query.queryKey))
          .filter((id): id is string => id !== null),
      );
      for (const id of ids) refreshRecipients(queryClient, id);
    },
  });
}

/**
 * The recipients of a campaign as it sends, read again only while they are on
 * screen (the Contatos tab), and only their first page: the pages after it are
 * dropped rather than each read again. Off screen they are only marked stale.
 */
export function refreshRecipients(queryClient: QueryClient, id: string) {
  const queryKey = queryKeys.emailMarketing.campaignRecipients(id);
  const isOnScreen =
    queryClient.getQueryCache().findAll({ queryKey, type: "active" }).length > 0;
  if (!isOnScreen) {
    void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
    return;
  }
  queryClient.setQueriesData<InfiniteData<EmailRecipientPage, string | null>>(
    { queryKey, type: "active" },
    (data) =>
      data && data.pages.length > 1
        ? { pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) }
        : data,
  );
  void queryClient.invalidateQueries({ queryKey, type: "active" });
}

/** What the recipients are filtered by: what happened to the e-mail, or the
 *  status of one that did not leave. */
export type EmailRecipientFilter =
  | EmailRecipientEventType
  | Exclude<EmailRecipientStatus, EmailRecipientEventType>;

export const isRecipientEvent = (
  filter: EmailRecipientFilter,
): filter is EmailRecipientEventType =>
  (EMAIL_RECIPIENT_EVENT_TYPES as readonly string[]).includes(filter);

/** A campaign's recipients, a page at a time (by id), by status or
 *  event and found by name or e-mail on the API. */
export function useEmailRecipients(
  id: string,
  filter: EmailRecipientFilter | null,
  search = "",
) {
  return useInfiniteQuery({
    queryKey: queryKeys.emailMarketing.recipients(id, filter, search),
    queryFn: ({ pageParam, signal }) =>
      repositories.emailCampaigns.recipients(
        id,
        {
          limit: RECIPIENTS_PAGE,
          ...(filter
            ? isRecipientEvent(filter)
              ? { event: filter }
              : { status: filter }
            : {}),
          ...(search ? { search } : {}),
          ...(pageParam ? { cursor: pageParam } : {}),
        },
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    placeholderData: keepPreviousData,
  });
}

/** Who an audience reaches and how long it takes, for the summary of a new
 *  campaign. */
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

/** Every list, count and the quota move with a campaign. */
function useRefreshCampaigns() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.emailMarketing.campaigns(),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.emailMarketing.quota(),
      }),
      // "N campanhas" on the templates.
      queryClient.invalidateQueries({
        queryKey: queryKeys.emailMarketing.templates(),
        exact: true,
      }),
      // The contacts' filter by campaign.
      queryClient.invalidateQueries({
        queryKey: queryKeys.contacts.campaignOptions(),
      }),
    ]);
}

export function useCreateEmailCampaign() {
  const refresh = useRefreshCampaigns();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (input: CreateEmailCampaignInput) =>
      repositories.emailCampaigns.create(input),
    onSuccess: refresh,
    onError: (error) => handleError(error),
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
