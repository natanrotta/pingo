import { useRetryBlocked } from "@/shared/hooks/useRetryBlocked";
import { retryDeadline } from "@/core/errors/AppError";
import { useAuth } from "@/modules/auth";
import { memo, useEffect, useState } from "react";
import {
  Box,
  Button,
  Flex,
  Icon,
  Skeleton,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { AiActionModal, useAiAction } from "@/modules/ai-actions";
import type { DealEvent } from "@/modules/pipeline/domain/entities/Pipeline";
import { useDealHistory } from "@/modules/pipeline/application/query/usePipelineDeals";
import {
  dealEventActor,
  dealEventText,
} from "@/modules/pipeline/presentation/utils/dealHistory";
import { FiActivity, FiClock, FiExternalLink } from "@/shared/components/icons";
import { AssigneeAvatar } from "@/shared/components/ui/AssigneeAvatar";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { Timeline } from "@/shared/components/ui/Timeline";
import { useNotify } from "@/shared/hooks/useNotify";

interface DealHistoryTabProps {
  pipelineId: string;
  dealId: string;
}

const SKELETON_LINES = ["70%", "55%", "62%", "48%"];

/**
 * What happened to a deal, the newest first, on a timeline by day: what, who
 * (the user, an agent, Pingo or the contact) and when. A line that came from an agent's action
 * opens that action over the deal. Read when the tab opens.
 */
export function DealHistoryTab({ pipelineId, dealId }: DealHistoryTabProps) {
  const { t } = useTranslation("pipeline");
  const { t: tc } = useTranslation("common");
  const { showError } = useNotify();
  const query = useDealHistory(pipelineId, dealId);
  const wait = useRetryBlocked(retryDeadline(query));
  const [actionId, setActionId] = useState<string | null>(null);
  const canViewAction = useAuth().user?.active?.features.includes("AI_ACTIONS");
  const action = useAiAction(canViewAction ? actionId : null);

  const { isError: isActionError, error: actionError } = action;
  useEffect(() => {
    if (!isActionError) return;
    showError(actionError, t("deals.history.actionError"));
    setActionId(null);
  }, [isActionError, actionError, showError, t]);

  if (query.isPending) {
    return (
      <Stack gap="4" aria-hidden data-cy="pipeline-deal-history-loading">
        {SKELETON_LINES.map((width) => (
          <Flex key={width} gap="3" align="center">
            <Skeleton boxSize="26px" borderRadius="full" flexShrink={0} />
            <Stack gap="1.5" flex="1">
              <Skeleton h="3.5" w={width} />
              <Skeleton h="3" w="32%" />
            </Stack>
          </Flex>
        ))}
      </Stack>
    );
  }
  if (query.isError) {
    return (
      <Stack gap="2" align="flex-start">
        <Text fontSize="sm" color="text.muted">
          {t("deals.history.loadError")}
        </Text>
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={wait || query.isFetching}
          onClick={() => void query.refetch()}
        >
          {t("error.retry")}
        </Button>
      </Stack>
    );
  }
  const { events } = query.data;
  if (events.length === 0) {
    return (
      <EmptyState
        size="sm"
        icon={FiClock}
        title={t("deals.history.empty.title")}
        description={t("deals.history.empty.description")}
      />
    );
  }
  return (
    <>
      <Box opacity={query.isFetching ? 0.7 : 1} transition="opacity 150ms ease">
        <Timeline
          dataCy="pipeline-deal-history"
          items={events.map((event) => ({
            id: event.id,
            at: event.occurredAt,
            dataCy: "pipeline-deal-event",
            content: dealEventText(event, t, tc),
            meta: dealEventActor(event, t),
            marker: <DealEventMarker event={event} />,
            aside:
              canViewAction && event.aiActionId ? (
                <ViewActionButton
                  actionId={event.aiActionId}
                  isOpening={actionId === event.aiActionId && action.isLoading}
                  onOpenAction={setActionId}
                />
              ) : undefined,
          }))}
        />
      </Box>
      {canViewAction && actionId && action.data ? (
        <AiActionModal action={action.data} onClose={() => setActionId(null)} />
      ) : null}
    </>
  );
}

/** Who did it: their avatar, or a pulse for Pingo and the contact. */
const DealEventMarker = memo(function DealEventMarker({
  event,
}: {
  event: DealEvent;
}) {
  if (event.actor) return <AssigneeAvatar assignee={event.actor} size={26} />;
  return (
    <Flex
      as="span"
      align="center"
      justify="center"
      boxSize="26px"
      borderRadius="full"
      bg="bg.hover"
      color="text.secondary"
      boxShadow="0 0 0 3px {colors.bg.surface}"
      aria-hidden
    >
      <Icon boxSize="3.5">
        <FiActivity />
      </Icon>
    </Flex>
  );
});

interface ViewActionButtonProps {
  actionId: string;
  /** Its action is being read, to be opened. */
  isOpening: boolean;
  /** Must be stable. */
  onOpenAction: (actionId: string) => void;
}

/** A line that came from an agent's action opens that action. */
const ViewActionButton = memo(function ViewActionButton({
  actionId,
  isOpening,
  onOpenAction,
}: ViewActionButtonProps) {
  const { t } = useTranslation("pipeline");
  return (
    <Button
      type="button"
      size="xs"
      variant="outline"
      flexShrink={0}
      loading={isOpening}
      onClick={() => onOpenAction(actionId)}
      data-cy="pipeline-deal-event-action"
    >
      {t("deals.history.viewAction")}
      <Icon boxSize="3" aria-hidden>
        <FiExternalLink />
      </Icon>
    </Button>
  );
});
