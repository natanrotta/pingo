import { useId, useState } from "react";
import {
  Box,
  Button,
  Flex,
  Link,
  Skeleton,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { CopyButton } from "@/shared/components/ui/CopyButton";
import { Notice } from "@/shared/components/ui/Notice";
import { PageTabs } from "@/shared/components/ui/PageTabs";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { formatDateTime } from "@/shared/utils/date";
import {
  useWorkAttempts,
  useWorkEvents,
} from "@/modules/ai-actions/application/query/useAgentWorks";
import type { AgentWork } from "@/modules/ai-actions/domain/entities/Agent";

type Work = Pick<AgentWork, "id" | "subject"> & Partial<AgentWork>;
interface TraceProps {
  agentId: string;
  work: Work;
}

function ActionLink({ id, title }: { id: string; title: string }) {
  return (
    <Link
      href={`/ai-actions?tab=history&action=${encodeURIComponent(id)}`}
      target="_blank"
      rel="noopener noreferrer"
      fontSize="sm"
      textDecoration="underline"
      overflowWrap="anywhere"
    >
      {title}
    </Link>
  );
}

function PageControls({
  query,
}: {
  query: ReturnType<typeof useWorkEvents> | ReturnType<typeof useWorkAttempts>;
}) {
  const { t } = useTranslation("aiActions");
  if (query.isPending) return <Skeleton h="10" />;
  if (query.isError)
    return (
      <Notice
        tone="warning"
        action={
          <Button
            size="xs"
            variant="outline"
            loading={query.isFetching}
            onClick={() =>
              void (query.isFetchNextPageError
                ? query.fetchNextPage()
                : query.refetch())
            }
          >
            {t("common:actions.retry")}
          </Button>
        }
      >
        {t("agent.trace.error")}
      </Notice>
    );
  if (!query.hasNextPage) return null;
  return (
    <Button
      size="xs"
      alignSelf="start"
      variant="outline"
      loading={query.isFetchingNextPage}
      onClick={() => void query.fetchNextPage()}
    >
      {t("list.loadMore")}
    </Button>
  );
}

function Events({ agentId, work }: TraceProps) {
  const { t } = useTranslation("aiActions");
  const query = useWorkEvents(agentId, work.id);
  const events = query.data?.pages.flatMap((page) => page.events);
  return (
    <Stack gap="2">
      {query.data?.pages.some((page) => page.incomplete) ? (
        <Notice tone="warning">{t("agent.trace.incomplete")}</Notice>
      ) : null}
      {events?.length === 0 ? <Text>{t("agent.trace.noEvents")}</Text> : null}
      {events?.map((event) => (
        <Box
          key={event.seq}
          borderBottomWidth="1px"
          borderColor="border.subtle"
          pb="2"
        >
          <Flex align="center" gap="1">
            <Text fontWeight="medium">
              {t(`webhooks:events.${event.type}`)}
            </Text>
            <CopyButton
              size="2xs"
              value={event.eventId}
              title={t("agent.trace.copyEvent")}
              ariaLabel={t("agent.trace.copyEvent")}
            />
          </Flex>
          <Text fontSize="xs" color="text.secondary">
            #{event.seq} · {formatDateTime(event.timestamp)} · {event.source}
          </Text>
          {event.data.aiActionId ? (
            <ActionLink
              id={event.data.aiActionId}
              title={t("agent.trace.openAction")}
            />
          ) : null}
        </Box>
      ))}
      <PageControls query={query} />
    </Stack>
  );
}

function Attempts({ agentId, work }: TraceProps) {
  const { t } = useTranslation("aiActions");
  const query = useWorkAttempts(agentId, work.id);
  const items = query.data?.pages.flatMap((page) => page.items);
  return (
    <Stack gap="2">
      {items?.length === 0 ? <Text>{t("agent.trace.noAttempts")}</Text> : null}
      {items?.map((item) => (
        <Box
          key={item.id}
          borderBottomWidth="1px"
          borderColor="border.subtle"
          pb="2"
        >
          <Flex align="center" wrap="wrap" gap="1.5">
            <Text fontWeight="medium">
              {item.via === "pull" ? "work_next" : "Webhook"} · #{item.attempt}
            </Text>
            <StatusBadge
              label={t(`agent.trace.outcomes.${item.outcome}`)}
              status={
                ["confirmed", "accepted"].includes(item.outcome)
                  ? "success"
                  : ["failed", "expired"].includes(item.outcome)
                    ? "error"
                    : ["retry", "interrupted"].includes(item.outcome)
                      ? "warning"
                      : "neutral"
              }
            />
            {item.httpCode ? (
              <Text fontSize="xs">HTTP {item.httpCode}</Text>
            ) : null}
            <CopyButton
              size="2xs"
              value={item.id}
              title={t("agent.trace.copyAttempt")}
              ariaLabel={t("agent.trace.copyAttempt")}
            />
          </Flex>
          <Text fontSize="xs" color="text.secondary">
            {formatDateTime(item.startedAt)}
            {item.finishedAt
              ? ` · ${Math.max(0, Date.parse(item.finishedAt) - Date.parse(item.startedAt))} ms`
              : null}
          </Text>
          {item.error ? (
            <Text fontSize="xs">
              {t(`webhooks:errors.${item.error}`, { defaultValue: item.error })}
            </Text>
          ) : null}
          {item.nextAt ? (
            <Text fontSize="xs">
              {t("agent.queue.when.check", {
                date: formatDateTime(item.nextAt),
              })}
            </Text>
          ) : null}
        </Box>
      ))}
      <PageControls query={query} />
    </Stack>
  );
}

/** Shared by the queue and an action's origin. Mount only the open page. */
export function AgentWorkTrace({ agentId, work }: TraceProps) {
  const { t } = useTranslation("aiActions");
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState(
    work.subject.type === "action" ? "executions" : "events",
  );
  const id = useId();
  const actions = work.actions ?? [];
  const tabs = [
    "events",
    ...(work.actions || work.subject.type === "action" ? ["executions"] : []),
    "attempts",
  ];
  return (
    <Box minW={0} maxW="full" fontSize="sm">
      <Button
        size="xs"
        variant="ghost"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {t(open ? "agent.trace.hide" : "agent.trace.show")}
      </Button>
      <Box id={id} hidden={!open}>
        {open ? (
          <PageTabs
            px="0"
            value={tab}
            onChange={setTab}
            ariaLabel={t("agent.trace.show")}
            items={tabs.map((value) => ({
              value,
              label: t(`agent.trace.${value}`),
            }))}
          >
            <Stack py="3" gap="2">
              {work.confirmedAt ? (
                <Text color="text.secondary" fontSize="xs">
                  {t("agent.trace.confirmed", {
                    date: formatDateTime(work.confirmedAt),
                  })}
                </Text>
              ) : null}
              {tab === "events" ? (
                <Events agentId={agentId} work={work} />
              ) : tab === "attempts" ? (
                <Attempts agentId={agentId} work={work} />
              ) : (
                <>
                  {work.subject.type === "action" ? (
                    <ActionLink
                      id={work.subject.id}
                      title={t("agent.trace.openDecision")}
                    />
                  ) : null}
                  {!actions.length && work.subject.type !== "action" ? (
                    <Text>{t("agent.trace.noActions")}</Text>
                  ) : null}
                  {actions.map((action) => (
                    <Box key={action.id}>
                      <ActionLink id={action.id} title={action.title} />
                      <Text fontSize="xs" color="text.secondary">
                        {t(`statuses.${action.status}`)}
                      </Text>
                    </Box>
                  ))}
                  {actions.length >= 20 ? (
                    <Text fontSize="xs">{t("agent.trace.preview")}</Text>
                  ) : null}
                </>
              )}
            </Stack>
          </PageTabs>
        ) : null}
      </Box>
    </Box>
  );
}
