import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNotify } from "@/shared/hooks/useNotify";
import type { AiAction } from "@/modules/ai-actions/domain/entities/AiAction";
import {
  type AiActionDecision,
  useAnswerAiAction,
  useFollowAiActionRun,
} from "@/modules/ai-actions/presentation/hooks/useAiActions";
import { handedOver } from "@/modules/ai-actions/presentation/utils/aiActionDisplay";

/**
 * Every answer to an action, with what each one says when it is done, for a
 * line of Pendentes and for the action's modal. One answer at a time: `busy`
 * names the one on its way.
 *
 * @param onDone after an answer was taken (the modal closes).
 */
export function useAiActionDecisions(onDone?: () => void) {
  const { t } = useTranslation("aiActions");
  const { showSuccess, showWarning } = useNotify();
  const { mutate, isPending, variables } = useAnswerAiAction();
  const followRun = useFollowAiActionRun();

  const busy: { id: string; decision: AiActionDecision } | null = isPending
    ? variables
    : null;

  /** Said yes to, or asked to run again: how it ends is told later. */
  const run = useCallback(
    (action: AiAction, decision: "approve" | "retry") =>
      mutate(
        { id: action.id, decision },
        {
          onSuccess: () => {
            showSuccess(t(`toasts.${decision}`));
            onDone?.();
            void followRun(action.id).then((detail) => {
              if (
                detail?.status === "failed" ||
                detail?.status === "unconfirmed"
              )
                showWarning(
                  t(`toasts.run.${detail.status}`, { title: action.title }),
                );
            });
          },
        },
      ),
    [followRun, mutate, onDone, showSuccess, showWarning, t],
  );

  const answer = useCallback(
    (
      action: AiAction,
      given:
        | { decision: "refuse" | "assume" | "close" | "confirm" }
        | { decision: "adjust"; reason: string },
      done: string,
    ) =>
      mutate(
        { id: action.id, ...given },
        {
          onSuccess: () => {
            showSuccess(done);
            onDone?.();
          },
        },
      ),
    [mutate, onDone, showSuccess],
  );

  const answers = useMemo(
    () => ({
      approve: (action: AiAction) => run(action, "approve"),
      retry: (action: AiAction) => run(action, "retry"),
      refuse: (action: AiAction) =>
        answer(
          action,
          { decision: "refuse" },
          t(`toasts.refused.${handedOver(action) ?? "none"}`),
        ),
      assume: (action: AiAction) =>
        answer(
          action,
          { decision: "assume" },
          t("toasts.assumed", { agent: action.agent.name }),
        ),
      giveBack: (action: AiAction) =>
        answer(
          action,
          { decision: "close" },
          t("toasts.givenBack", { agent: action.agent.name }),
        ),
      confirm: (action: AiAction) =>
        answer(action, { decision: "confirm" }, t("toasts.confirmed")),
      adjust: (action: AiAction, reason: string) =>
        answer(
          action,
          { decision: "adjust", reason },
          t("toasts.adjust", { agent: action.agent.name }),
        ),
    }),
    [answer, run, t],
  );

  return useMemo(() => ({ ...answers, busy }), [answers, busy]);
}
