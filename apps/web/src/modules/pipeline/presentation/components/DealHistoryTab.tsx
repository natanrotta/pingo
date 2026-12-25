import { useTranslation } from "react-i18next";
import { ActivityTimeline } from "@/modules/activity";
import { useDealHistory } from "@/modules/pipeline/application/query/usePipelineDeals";

interface DealHistoryTabProps {
  pipelineId: string;
  dealId: string;
}

/** What happened to a deal, the newest first. Read when the tab opens. */
export function DealHistoryTab({ pipelineId, dealId }: DealHistoryTabProps) {
  const { t } = useTranslation("pipeline");
  const query = useDealHistory(pipelineId, dealId);
  return (
    <ActivityTimeline
      query={query}
      emptyDescription={t("deals.history.emptyDescription")}
    />
  );
}
