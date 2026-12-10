import { useCallback, useMemo } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import {
  useQrPairingSession,
  type QrPairingSource,
} from "@/modules/devices";
import type {
  AiNoticePreviewInput,
  AiNoticeSettings,
  UpdateAiNoticeSettingsInput,
} from "@/modules/ai-actions/domain/entities/AiNotice";

/** The WhatsApp notices of the account: the notifier, the user's number, what
 *  arrives and the approval message. */
export function useAiNoticeSettings() {
  return useQuery({
    queryKey: queryKeys.aiActions.notices(),
    queryFn: ({ signal }) => repositories.aiNotices.get(signal),
  });
}

/** Every change answers the settings as they are after it: they go straight
 *  into the cache, with no second read. */
function useNoticeChange<TInput>(
  mutationFn: (input: TInput) => Promise<AiNoticeSettings>,
) {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn,
    onSuccess: (settings) => {
      queryClient.setQueryData(queryKeys.aiActions.notices(), settings);
    },
    onError: (error) => handleError(error),
  });
}

/** What arrives, and the approval message with its two answers. */
export function useUpdateAiNoticeSettings() {
  return useNoticeChange((input: UpdateAiNoticeSettingsInput) =>
    repositories.aiNotices.update(input),
  );
}

/** Creates the notifier when there is none and starts its pairing. */
export function useConnectAiNotifier() {
  return useNoticeChange(() => repositories.aiNotices.connectNotifier());
}

/** Unlinks the notifier and removes it: the requests stay only on the panel. */
export function useRemoveAiNotifier() {
  return useNoticeChange(() => repositories.aiNotices.removeNotifier());
}

/** Sends the code to the number, through the notifier. */
export function useSendAiNoticeCode() {
  return useNoticeChange((phone: string) =>
    repositories.aiNotices.sendCode(phone),
  );
}

/** The number becomes the user's once its code is confirmed. */
export function useConfirmAiNoticeCode() {
  return useNoticeChange((code: string) =>
    repositories.aiNotices.confirmCode(code),
  );
}

/**
 * Pairs the notifier while `isActive`, with the same session and QR as a
 * device's (`useQrPairingSession`). It is no device: its connect and its QR
 * have their own routes, and what settles is read again in the settings.
 */
export function useAiNotifierPairing(isActive: boolean) {
  const queryClient = useQueryClient();
  const { mutate: connect } = useConnectAiNotifier();
  const onSettled = useCallback(
    () =>
      void queryClient.invalidateQueries({
        queryKey: queryKeys.aiActions.notices(),
      }),
    [queryClient],
  );
  const source = useMemo<QrPairingSource>(
    () => ({
      connect: (callbacks) => connect(undefined, callbacks),
      qrKey: (attempt) => queryKeys.aiActions.notifierQr(attempt),
      fetchQr: (signal) => repositories.aiNotices.getNotifierQr(signal),
      onSettled,
    }),
    [connect, onSettled],
  );
  return useQrPairingSession(source, isActive);
}

/**
 * A notice as it would arrive, for what is on the form. A new input keeps the
 * text before it on screen until its own comes; a refusal (a message that
 * cannot be sent as it is) is not asked again by itself.
 */
export function useAiNoticePreview(
  input: AiNoticePreviewInput,
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.aiActions.noticePreview(input),
    queryFn: ({ signal }) => repositories.aiNotices.preview(input, signal),
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
  });
}
