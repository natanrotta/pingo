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
import type { AccountEventDTO, AccountHistoryDTO } from "@pingo/shared-types";
import type { UseQueryResult } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useFeature } from "@/core/access/FeatureContext";
import { retryDeadline } from "@/core/errors/AppError";
import {
  activityActor,
  activityDeal,
  activityText,
} from "@/modules/activity/presentation/utils/activityText";
import { AiActionModal, useAiAction } from "@/modules/ai-actions";
import { FiActivity, FiClock, FiExternalLink } from "@/shared/components/icons";
import { AssigneeAvatar } from "@/shared/components/ui/AssigneeAvatar";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { Timeline } from "@/shared/components/ui/Timeline";
import { useNotify } from "@/shared/hooks/useNotify";
import { useRetryBlocked } from "@/shared/hooks/useRetryBlocked";

interface ActivityTimelineProps {
  /** The history, read by the module it belongs to. */
  query: UseQueryResult<AccountHistoryDTO>;
  /** What will show here, said while nothing does. */
  emptyDescription: string;
  /** Says which deal each line is about: the history of a contact tells many
   *  together. */
  showsDeals?: boolean;
}

const SKELETON_LINES = ["70%", "55%", "62%", "48%"];

/**
 * What happened to a contact or a deal, the newest first, on a timeline by
 * day: what, who (the user, an agent, Pingo or the contact) and when. A line
 * that came from an agent's action opens that action over it.
 */
export function ActivityTimeline({
  query,
  emptyDescription,
  showsDeals = false,
}: ActivityTimelineProps) {
  const { t } = useTranslation(["activity", "common", "contacts"]);
  const { showError } = useNotify();
  const wait = useRetryBlocked(retryDeadline(query));
  const [actionId, setActionId] = useState<string | null>(null);
  const canViewAction = useFeature("AI_ACTIONS");
  const action = useAiAction(canViewAction ? actionId : null);

  const { isError: isActionError, error: actionError } = action;
  useEffect(() => {
    if (!isActionError) return;
    showError(actionError, t("actionError"));
    setActionId(null);
  }, [isActionError, actionError, showError, t]);

  if (query.isPending) {
    return (
      <Stack gap="4" aria-hidden data-cy="activity-loading">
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
          {t("loadError")}
        </Text>
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={wait || query.isFetching}
          onClick={() => void query.refetch()}
        >
          {t("retry")}
        </Button>
      </Stack>
    );
  }
  const { events, notes } = query.data;
  if (events.length === 0) {
    return (
      <EmptyState
        size="sm"
        icon={FiClock}
        title={t("empty.title")}
        description={emptyDescription}
      />
    );
  }
  return (
    <>
      <Box opacity={query.isFetching ? 0.7 : 1} transition="opacity 150ms ease">
        <Timeline
          dataCy="activity-timeline"
          items={events.map((event) => ({
            id: event.id,
            at: event.occurredAt,
            dataCy: "activity-event",
            content: (
              <EventContent
                text={activityText(event, t)}
                note={
                  event.type === "deal.note_added"
                    ? notes?.[event.payload.noteId]
                    : undefined
                }
              />
            ),
            meta: [
              activityActor(event, t),
              showsDeals ? activityDeal(event, t) : null,
            ]
              .filter(Boolean)
              .join(" · "),
            marker: <EventMarker actor={event.actor} />,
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

interface EventContentProps {
  text: string;
  /** What was written, when the line tells of a note. */
  note: string | undefined;
}

/** What happened and, of a note, the note as it was typed. */
const EventContent = memo(function EventContent({
  text,
  note,
}: EventContentProps) {
  if (!note) return text;
  return (
    <>
      {text}
      <Text
        mt="1"
        px="3"
        py="2"
        borderRadius="md"
        bg="bg.subtle"
        whiteSpace="pre-wrap"
        overflowWrap="anywhere"
        data-cy="activity-note"
      >
        {note}
      </Text>
    </>
  );
});

/** Who did it: their avatar, or a pulse for Pingo and the contact. */
const EventMarker = memo(function EventMarker({
  actor,
}: Pick<AccountEventDTO, "actor">) {
  if (actor) return <AssigneeAvatar assignee={actor} size={26} />;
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
  const { t } = useTranslation("activity");
  return (
    <Button
      type="button"
      size="xs"
      variant="outline"
      flexShrink={0}
      loading={isOpening}
      onClick={() => onOpenAction(actionId)}
      data-cy="activity-event-action"
    >
      {t("viewAction")}
      <Icon boxSize="3" aria-hidden>
        <FiExternalLink />
      </Icon>
    </Button>
  );
});
