import { useTranslation } from "react-i18next";
import { useOpenHandoff } from "@/modules/ai-actions";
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
 * When the agent asked for a person, it says so, with the agent's reason.
 * Nothing is drawn for a deal with a person or with nobody that no agent
 * passed on.
 */
export function DealAgentBanner({ deal, pipelineId }: DealAgentBannerProps) {
  const { t } = useTranslation("pipeline");
  const { assign, isSaving } = useDealAssignee(pipelineId, deal.id);
  const handoff = useOpenHandoff({ dealId: deal.id });
  const { assignee } = deal;
  const agent =
    handoff?.agent ?? (assignee?.type === "agent" ? assignee : null);
  if (!agent) return null;

  return (
    <AgentBanner
      variant="card"
      agent={agent}
      title={t(
        handoff ? "deals.assignee.handedOff" : "deals.assignee.attending",
        { name: agent.name },
      )}
      description={
        handoff
          ? (handoff.reason ?? t("deals.assignee.handedOffHint"))
          : t("deals.assignee.attendingHint")
      }
      actionLabel={t("deals.assignee.takeOver")}
      onAction={() => assign({ type: "user" })}
      isBusy={isSaving}
      dataCy="pipeline-deal-agent-banner"
      actionDataCy="pipeline-deal-take-over"
    />
  );
}
