import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import type {
  EmailConnection,
  SaveEmailConnectionInput,
  UpdateEmailSenderInput,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";

/** The account's MillionSend connection; `null` while not connected. */
export function useEmailConnection() {
  return useQuery({
    queryKey: queryKeys.emailMarketing.connection(),
    queryFn: ({ signal }) => repositories.emailConnection.get(signal),
  });
}

function useStoreConnection() {
  const queryClient = useQueryClient();
  return (connection: EmailConnection | null) =>
    queryClient.setQueryData(queryKeys.emailMarketing.connection(), connection);
}

/** No `onError`: the form says a refused key or domain in place. */
export function useSaveEmailConnection() {
  const store = useStoreConnection();
  return useMutation({
    mutationFn: (input: SaveEmailConnectionInput) =>
      repositories.emailConnection.save(input),
    onSuccess: store,
  });
}

/** No `onError`: the form says a refused domain in place. */
export function useUpdateEmailSender() {
  const store = useStoreConnection();
  return useMutation({
    mutationFn: (input: UpdateEmailSenderInput) =>
      repositories.emailConnection.updateSender(input),
    onSuccess: store,
  });
}

/** A refused key marks the connection INVALID on the server: it is read
 *  again whatever the outcome. */
export function useTestEmailConnection() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: () => repositories.emailConnection.test(),
    onError: (error) => handleError(error),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.emailMarketing.connection(),
      }),
  });
}

export function useDisconnectEmail() {
  const store = useStoreConnection();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: () => repositories.emailConnection.disconnect(),
    onSuccess: () => store(null),
    onError: (error) => handleError(error),
  });
}

/** "Registrar de novo": the connection comes back with the new webhook, or
 *  is read again to say why it could not. */
export function useRegisterEmailWebhook() {
  const queryClient = useQueryClient();
  const store = useStoreConnection();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: () => repositories.emailConnection.registerWebhook(),
    onSuccess: store,
    onError: (error) => {
      handleError(error);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.emailMarketing.connection(),
        exact: true,
      });
    },
  });
}

/** The sending domain's tracking, read from MillionSend ("Verificar" reads
 *  it again). Only while connected; no retry: the card says the failure. */
export function useEmailTracking(isConnected: boolean) {
  return useQuery({
    queryKey: queryKeys.emailMarketing.tracking(),
    queryFn: ({ signal }) => repositories.emailConnection.tracking(signal),
    enabled: isConnected,
    retry: false,
    staleTime: 60_000,
  });
}

export function useEnableEmailTracking() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: () => repositories.emailConnection.enableTracking(),
    onSuccess: (tracking) =>
      queryClient.setQueryData(queryKeys.emailMarketing.tracking(), tracking),
    onError: (error) => handleError(error),
  });
}
