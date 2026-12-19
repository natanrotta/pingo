import { publishSessionChange } from "@/core/http/sessionBoundary";
import { useQueryClient } from "@tanstack/react-query";
import { useNotify } from "@/shared/hooks/useNotify";
import { repositories } from "@/core/di/repositories";
export function useSelectAccount() {
  const cache = useQueryClient();
  const { showError } = useNotify();
  return async (accountId: string) => {
    try {
      await repositories.auth.selectAccount(accountId);
      cache.clear();
      publishSessionChange();
      window.location.replace("/");
    } catch (error) {
      showError(error);
    }
  };
}
