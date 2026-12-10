import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { UserAvatarRef } from "@pingo/shared-types";
import { useAuth } from "@/modules/auth";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import { useNotify } from "@/shared/hooks/useNotify";

/** Saves the name on the profile; the session's user follows. */
export function useSaveName() {
  const { t } = useTranslation("settings");
  const { updateProfile } = useAuth();
  const { showSuccess } = useNotify();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (name: string) => updateProfile({ name }),
    onSuccess: () => showSuccess(t("profile.nameSaved")),
    onError: (error) => handleError(error, t("profile.nameError")),
  });
}

/**
 * Saves the illustration picked in the gallery; the session's user follows,
 * so it changes wherever the user shows. The chats and the deals that are
 * with the user carry a copy of it, so they are read again.
 */
export function useSaveAvatar() {
  const { t } = useTranslation("settings");
  const { updateProfile } = useAuth();
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (avatarRef: UserAvatarRef) => updateProfile({ avatarRef }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.conversations.all,
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.pipeline.all }),
      ]),
    onError: (error) => handleError(error, t("profile.avatar.error")),
  });
}
