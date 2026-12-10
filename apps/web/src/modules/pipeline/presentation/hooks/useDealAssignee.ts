import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { DealAssigneeTarget } from "@/modules/pipeline/domain/entities/Pipeline";
import { useSetDealAssignee } from "@/modules/pipeline/presentation/hooks/usePipelineDeals";
import { useNotify } from "@/shared/hooks/useNotify";

/**
 * The hand-over of an open deal, for its selector and its banner: it says
 * what it did, and whether one is being saved.
 */
export function useDealAssignee(pipelineId: string, dealId: string) {
  const { t } = useTranslation("pipeline");
  const { showSuccess } = useNotify();
  const { mutate, isPending } = useSetDealAssignee(pipelineId);
  const assign = useCallback(
    (assignee: DealAssigneeTarget) =>
      mutate(
        { id: dealId, assignee },
        {
          onSuccess: (now) =>
            showSuccess(
              now === null
                ? t("deals.assignee.unassigned")
                : now.type === "user"
                  ? t("deals.assignee.taken")
                  : t("deals.assignee.changed", { name: now.name }),
            ),
        },
      ),
    [mutate, dealId, showSuccess, t],
  );
  return { assign, isSaving: isPending };
}
