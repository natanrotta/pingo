import { useTranslation } from "react-i18next";
import type { DealCard } from "@/modules/pipeline/domain/entities/Pipeline";
import { useDealAssignee } from "@/modules/pipeline/presentation/hooks/useDealAssignee";
import { AgentBanner } from "@/shared/components/ui/AgentBanner";

interface DealAgentBannerProps {
  deal: Pick<DealCard, "id" | "assignee">;
  pipelineId: string;
}

/**
 * Under the deal's fields while an agent holds it: who it is, and "Assumir",
 * which hands the deal to the user at once, apart from the modal's own save.
 * Nothing is drawn for a deal with a person or with nobody.
 */
export function DealAgentBanner({ deal, pipelineId }: DealAgentBannerProps) {
  const { t } = useTranslation("pipeline");
  const { assign, isSaving } = useDealAssignee(pipelineId, deal.id);
  const { assignee } = deal;
  if (assignee?.type !== "agent") return null;

  return (
    <AgentBanner
      variant="card"
      agent={assignee}
      title={t("deals.assignee.attending", { name: assignee.name })}
      description={t("deals.assignee.attendingHint")}
      actionLabel={t("deals.assignee.takeOver")}
      onAction={() => assign({ type: "user" })}
      isBusy={isSaving}
      dataCy="pipeline-deal-agent-banner"
      actionDataCy="pipeline-deal-take-over"
    />
  );
}
