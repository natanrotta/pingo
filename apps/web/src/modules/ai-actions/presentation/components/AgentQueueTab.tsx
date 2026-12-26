import { useCallback, useMemo, useState } from "react";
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
import { FiInbox, FiPause, FiPlay } from "@/shared/components/icons";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { Notice } from "@/shared/components/ui/Notice";
import { useNotify } from "@/shared/hooks/useNotify";
import {
  useAgentWorks,
  useResendAgentWork,
} from "@/modules/ai-actions/application/query/useAgentWorks";
import type { Agent } from "@/modules/ai-actions/domain/entities/Agent";
import { AgentWorkRow } from "@/modules/ai-actions/presentation/components/AgentWorkRow";
import {
  useAgentsList,
  useUpdateAgent,
} from "@/modules/ai-actions/presentation/hooks/useAgents";

interface AgentQueueTabProps {
  agent: Agent;
}

/** "Fila": what waits for the agent, what is with it and how the rest ended.
 *  Pausing acts at once and throws away what waits, so it asks first. */
export function AgentQueueTab({ agent }: AgentQueueTabProps) {
  const { t } = useTranslation("aiActions");
  const { showSuccess } = useNotify();
  // The modal holds the agent it opened with; Pingo can pause it meanwhile.
  const { data: agents } = useAgentsList({ watchQueue: true });
  const { active, queuePaused } =
    agents?.find(({ id }) => id === agent.id) ?? agent;
  const works = useAgentWorks(agent.id);
  const resend = useResendAgentWork(agent.id);
  const updateAgent = useUpdateAgent();
  const [isPausing, setIsPausing] = useState(false);
  const rows = useMemo(
    () => works.data?.pages.flatMap((page) => page.items) ?? [],
    [works.data],
  );

  const setPaused = (isPaused: boolean) =>
    updateAgent.mutate(
      { id: agent.id, input: { queuePaused: isPaused } },
      {
        onSuccess: () => {
          setIsPausing(false);
          showSuccess(
            t(isPaused ? "agent.queue.stopped" : "agent.queue.resumed"),
          );
          void works.refetch();
        },
      },
    );
  const closePause = useCallback(() => setIsPausing(false), []);
  const { mutate: sendAgain } = resend;
  const handleResend = useCallback(
    (workId: string) =>
      sendAgain(workId, {
        onSuccess: () => showSuccess(t("agent.queue.resent")),
      }),
    [sendAgain, showSuccess, t],
  );

  return (
    <Stack gap="4" data-cy="agent-queue">
      {!active ? (
        <Notice>{t("agent.queue.agentOff")}</Notice>
      ) : queuePaused ? (
        <Notice
          tone={queuePaused.reason === "manual" ? "warning" : "error"}
          title={t("agent.queue.paused")}
          action={
            <Button
              size="xs"
              variant="outline"
              loading={updateAgent.isPending}
              onClick={() => setPaused(false)}
            >
              <Icon boxSize={3}>
                <FiPlay />
              </Icon>
              {t("agent.queue.resume")}
            </Button>
          }
        >
          {t(`agent.queue.reasons.${queuePaused.reason}`)}
        </Notice>
      ) : (
        <Flex align="center" justify="space-between" gap="4">
          <Text fontSize="sm" color="text.secondary">
            {t("agent.queue.description")}
          </Text>
          <Button
            size="xs"
            variant="outline"
            flexShrink={0}
            onClick={() => setIsPausing(true)}
          >
            <Icon boxSize={3}>
              <FiPause />
            </Icon>
            {t("agent.queue.pause")}
          </Button>
        </Flex>
      )}

      {works.isError && works.data ? (
        <Notice tone="warning">{t("agent.queue.stale")}</Notice>
      ) : null}

      {works.isPending ? (
        <Stack gap="3" aria-hidden>
          <Skeleton h="14" />
          <Skeleton h="14" />
          <Skeleton h="14" />
        </Stack>
      ) : works.isError && !works.data ? (
        <Notice
          tone="error"
          action={
            <Button
              size="xs"
              variant="outline"
              loading={works.isFetching}
              onClick={() => void works.refetch()}
            >
              {t("common:actions.retry")}
            </Button>
          }
        >
          {t("agent.queue.error")}
        </Notice>
      ) : rows.length === 0 ? (
        <EmptyState
          size="sm"
          icon={FiInbox}
          title={t("agent.queue.empty.title")}
          description={t("agent.queue.empty.description")}
        />
      ) : (
        <Box>
          <Box as="ul" listStyleType="none" aria-label={t("agent.tabs.queue")}>
            {rows.map((work) => (
              <AgentWorkRow
                key={work.id}
                agentId={agent.id}
                work={work}
                onResend={handleResend}
                isResending={resend.isPending && resend.variables === work.id}
                isResendDisabled={
                  !active || queuePaused !== null || resend.isPending
                }
              />
            ))}
          </Box>
          {works.hasNextPage ? (
            <Button
              mt="2"
              size="xs"
              variant="outline"
              loading={works.isFetchingNextPage}
              onClick={() => void works.fetchNextPage()}
            >
              {t("list.loadMore")}
            </Button>
          ) : null}
        </Box>
      )}

      <ConfirmDialog
        isOpen={isPausing}
        onClose={closePause}
        onConfirm={() => setPaused(true)}
        title={t("agent.queue.pauseConfirm.title")}
        description={t("agent.queue.pauseConfirm.description")}
        confirmLabel={t("agent.queue.pause")}
        isLoading={updateAgent.isPending}
        isDanger
      />
    </Stack>
  );
}
