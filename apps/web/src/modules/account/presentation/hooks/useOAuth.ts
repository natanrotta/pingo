import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import type {
  OAuthAuthorizationParams,
  OAuthConsentDecisionInput,
} from "@/modules/account/domain/entities/OAuth";
import { authorizationRequestKey } from "@/modules/account/presentation/utils/oauthRequest";

/** What the consent screen shows: who asks, and the agents it can be. */
export function useOAuthConsentPreview(
  params: OAuthAuthorizationParams,
  enabled: boolean,
) {
  return useQuery({
    queryKey: queryKeys.account.oauthConsent(authorizationRequestKey(params)),
    queryFn: ({ signal }) =>
      repositories.account.previewOAuthConsent(params, signal),
    enabled,
    // A refused request stays refused: the screen says why.
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

/** Approves or denies. The page follows the answer out of the dashboard. */
export function useDecideOAuthConsent() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (input: OAuthConsentDecisionInput) =>
      repositories.account.decideOAuthConsent(input),
    // The answer carries the authorization code: never kept.
    gcTime: 0,
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.account.oauthGrants(),
      }),
    onError: (error) => handleError(error),
  });
}

/** The applications connected by OAuth. */
export function useOAuthGrants() {
  return useQuery({
    queryKey: queryKeys.account.oauthGrants(),
    queryFn: ({ signal }) => repositories.account.listOAuthGrants(signal),
  });
}

export function useRevokeOAuthGrant() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (id: string) => repositories.account.revokeOAuthGrant(id),
    // Also on an error: it may have been revoked elsewhere.
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.account.oauthGrants(),
      }),
    onError: (error) => handleError(error),
  });
}
