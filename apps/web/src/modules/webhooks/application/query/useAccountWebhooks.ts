import type { EventOperationsFilter } from "@pingo/shared-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AccountEventType } from "@pingo/shared-types";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { STALE_TIMES } from "@/core/query/staleTimes";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import type {
  AccountWebhook,
  CreateAccountWebhookInput,
  UpdateAccountWebhookInput,
} from "@/modules/webhooks/domain/entities/AccountWebhook";

/** The account's webhooks. Pingo pauses one and counts its failures on its
 *  own, so the list is read again while it is open. */
export function useAccountWebhooks() {
  return useQuery({
    queryKey: queryKeys.accountWebhooks.list(),
    queryFn: ({ signal }) => repositories.accountWebhooks.list(signal),
    staleTime: STALE_TIMES.volatile,
    refetchInterval: STALE_TIMES.subscription,
  });
}

/** The result carries the secret: show it once and drop it. */
export function useCreateAccountWebhook() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (input: CreateAccountWebhookInput) =>
      repositories.accountWebhooks.create(input),
    // The result is a secret: do not keep it in the mutation cache.
    gcTime: 0,
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.accountWebhooks.list(),
      }),
    onError: (error) => handleError(error),
  });
}

export function useUpdateAccountWebhook() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: UpdateAccountWebhookInput;
    }) => repositories.accountWebhooks.update(id, input),
    // The result can carry a secret: do not keep it in the mutation cache.
    gcTime: 0,
    onSuccess: ({ webhook }) =>
      queryClient.setQueryData<AccountWebhook[]>(
        queryKeys.accountWebhooks.list(),
        (list) =>
          list?.map((item) => (item.id === webhook.id ? webhook : item)),
      ),
    // Also on an error: it may be gone.
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.accountWebhooks.list(),
      }),
    onError: (error) => handleError(error),
  });
}

export function useDeleteAccountWebhook() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (id: string) => repositories.accountWebhooks.delete(id),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.accountWebhooks.list(),
      }),
    onError: (error) => handleError(error),
  });
}

/** The answer says what the receiver did; only a refusal of the API (a limit,
 *  a webhook that is gone) is an error. */
export function useTestAccountWebhook() {
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: ({
      id,
      eventType,
    }: {
      id: string;
      eventType: AccountEventType;
    }) => repositories.accountWebhooks.test(id, eventType),
    onError: (error) => handleError(error),
  });
}

/** What a webhook never took, the newest first; none read with no id. */
export function useFailedDeliveries(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.accountWebhooks.failed(id ?? ""),
    queryFn: ({ signal }) =>
      repositories.accountWebhooks.listFailed(id ?? "", signal),
    enabled: Boolean(id),
    staleTime: STALE_TIMES.volatile,
    refetchOnMount: "always",
  });
}

/** One of them again, or every one with no `deliveryId`. */
export function useResendFailedDeliveries(id: string) {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (deliveryId?: string) =>
      repositories.accountWebhooks.resend(id, deliveryId),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.accountWebhooks.list(),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.accountWebhooks.failed(id),
        }),
      ]),
    onError: (error) => handleError(error),
  });
}

export function useEventOperations(
  account: string,
  filter: EventOperationsFilter,
) {
  return useQuery({
    queryKey: queryKeys.accountWebhooks.operations(account, filter),
    queryFn: ({ signal }) =>
      repositories.accountWebhooks.operations(filter, signal),
    staleTime: STALE_TIMES.volatile,
    refetchInterval: filter.before ? false : 15000,
    refetchOnReconnect: "always",
    gcTime: 0,
  });
}
