import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useNotify } from "@/shared/hooks/useNotify";
import type { AiAction } from "@/modules/ai-actions/domain/entities/AiAction";
import {
  useApproveAiAction,
  useAssumeAiAction,
  useRefuseAiAction,
} from "@/modules/ai-actions/presentation/hooks/useAiActions";
import { handedOver } from "@/modules/ai-actions/presentation/utils/aiActionDisplay";

export type AiActionDecision = "approve" | "refuse" | "assume";

/**
 * Aprovar, Recusar and Assumir with what each one says when it is done, for
 * a line of Pendentes and for the action's modal. One answer at a time:
 * `busy` names the one on its way.
 *
 * @param onDone after an answer was taken (the modal closes).
 */
export function useAiActionDecisions(onDone?: () => void) {
  const { t } = useTranslation("aiActions");
  const { showSuccess, showWarning } = useNotify();
  const approveAction = useApproveAiAction();
  const refuseAction = useRefuseAiAction();
  const assumeAction = useAssumeAiAction();

  const busy: { id: string; decision: AiActionDecision } | null =
    approveAction.isPending
      ? { id: approveAction.variables, decision: "approve" }
      : refuseAction.isPending
        ? { id: refuseAction.variables, decision: "refuse" }
        : assumeAction.isPending
          ? { id: assumeAction.variables, decision: "assume" }
          : null;

  const approve = useCallback(
    (action: AiAction) =>
      approveAction.mutate(action.id, {
        onSuccess: (detail) => {
          // Approved, and then the action itself did not go through.
          if (detail.status === "failed") {
            showWarning(t("toasts.approvedFailed"));
          } else {
            showSuccess(t("toasts.approved", { agent: action.agent.name }));
          }
          onDone?.();
        },
      }),
    [approveAction, onDone, showSuccess, showWarning, t],
  );

  const refuse = useCallback(
    (action: AiAction) =>
      refuseAction.mutate(action.id, {
        onSuccess: () => {
          showSuccess(t(`toasts.refused.${handedOver(action) ?? "none"}`));
          onDone?.();
        },
      }),
    [refuseAction, onDone, showSuccess, t],
  );

  const assume = useCallback(
    (action: AiAction) =>
      assumeAction.mutate(action.id, {
        onSuccess: () => {
          showSuccess(t("toasts.assumed", { agent: action.agent.name }));
          onDone?.();
        },
      }),
    [assumeAction, onDone, showSuccess, t],
  );

  return { approve, refuse, assume, busy };
}
