import { memo, useEffect, useState } from "react";
import {
  Button,
  chakra,
  Flex,
  Icon,
  Skeleton,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { AiActionModal, useAiAction } from "@/modules/ai-actions";
import type { DealEvent } from "@/modules/pipeline/domain/entities/Pipeline";
import { useDealHistory } from "@/modules/pipeline/presentation/hooks/usePipelineDeals";
import {
  dealEventActor,
  dealEventText,
} from "@/modules/pipeline/presentation/utils/dealHistory";
import { FiActivity, FiClock, FiExternalLink } from "@/shared/components/icons";
import { AssigneeAvatar } from "@/shared/components/ui/AssigneeAvatar";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { useNotify } from "@/shared/hooks/useNotify";
import { formatDateTime } from "@/shared/utils/date";

interface DealHistoryTabProps {
  pipelineId: string;
  dealId: string;
}

const SKELETON_LINES = ["70%", "55%", "62%", "48%"];

/**
 * What happened to a deal, the newest first: what, who (the user, an agent,
 * Pingo or the contact) and when. A line that came from an agent's action
 * opens that action over the deal. Read when the tab opens.
 */
export function DealHistoryTab({ pipelineId, dealId }: DealHistoryTabProps) {
  const { t } = useTranslation("pipeline");
  const { showError } = useNotify();
  const query = useDealHistory(pipelineId, dealId);
  const [actionId, setActionId] = useState<string | null>(null);
  const action = useAiAction(actionId);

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
      <Stack
        as="ol"
        gap="4"
        listStyleType="none"
        opacity={query.isFetching ? 0.7 : 1}
        transition="opacity 150ms ease"
        data-cy="pipeline-deal-history"
      >
        {events.map((event) => (
          <DealHistoryRow
            key={event.id}
            event={event}
            isOpening={actionId === event.aiActionId && action.isLoading}
            onOpenAction={setActionId}
          />
        ))}
      </Stack>
      {actionId && action.data ? (
        <AiActionModal action={action.data} onClose={() => setActionId(null)} />
      ) : null}
    </>
  );
}

interface DealHistoryRowProps {
  event: DealEvent;
  /** Its action is being read, to be opened. */
  isOpening: boolean;
  /** Must be stable. */
  onOpenAction: (actionId: string) => void;
}

const DealHistoryRow = memo(function DealHistoryRow({
  event,
  isOpening,
  onOpenAction,
}: DealHistoryRowProps) {
  const { t } = useTranslation("pipeline");
  const { t: tc } = useTranslation("common");
  const { actor, aiActionId } = event;
  return (
    <Flex as="li" gap="3" align="flex-start" data-cy="pipeline-deal-event">
      {actor ? (
        <AssigneeAvatar
          assignee={actor.type === "agent" ? actor : { type: "user" }}
          size={26}
        />
      ) : (
        <Flex
          as="span"
          align="center"
          justify="center"
          boxSize="26px"
          flexShrink={0}
          borderRadius="full"
          bg="bg.hover"
          color="text.secondary"
          aria-hidden
        >
          <Icon boxSize="3.5">
            <FiActivity />
          </Icon>
        </Flex>
      )}
      <Stack gap="0.5" flex="1" minW={0} lineHeight="1.4">
        <Text fontSize="sm" color="text.primary">
          {dealEventText(event, t, tc)}
        </Text>
        <Text fontSize="xs" color="text.muted">
          {dealEventActor(event, t)} ·{" "}
          <chakra.time dateTime={event.occurredAt} textStyle="numeric">
            {formatDateTime(event.occurredAt)}
          </chakra.time>
        </Text>
      </Stack>
      {aiActionId ? (
        <Button
          type="button"
          size="xs"
          variant="outline"
          flexShrink={0}
          loading={isOpening}
          onClick={() => onOpenAction(aiActionId)}
          data-cy="pipeline-deal-event-action"
        >
          {t("deals.history.viewAction")}
          <Icon boxSize="3" aria-hidden>
            <FiExternalLink />
          </Icon>
        </Button>
      ) : null}
    </Flex>
  );
});
