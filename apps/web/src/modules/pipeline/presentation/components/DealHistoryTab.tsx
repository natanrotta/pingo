import type { ReactNode } from "react";
import { Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { ActivityTimeline } from "@/modules/activity";
import { useDealHistory } from "@/modules/pipeline/application/query/usePipelineDeals";

interface DealHistoryTabProps {
  pipelineId: string;
  dealId: string;
  /** Where a note is written. */
  noteField: ReactNode;
}

/** What happened to a deal, the newest first, and where to write a note in it.
 *  Read when the tab opens. */
export function DealHistoryTab({
  pipelineId,
  dealId,
  noteField,
}: DealHistoryTabProps) {
  const { t } = useTranslation("pipeline");
  const query = useDealHistory(pipelineId, dealId);
  return (
    <Stack gap="6">
      {noteField}
      <ActivityTimeline
        query={query}
        emptyDescription={t("deals.history.emptyDescription")}
      />
    </Stack>
  );
}
