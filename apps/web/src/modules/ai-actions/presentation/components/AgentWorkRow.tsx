import { memo } from "react";
import { Button, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import type { AgentWork } from "@/modules/ai-actions/domain/entities/Agent";
import {
  WORK_TONES,
  workEvents,
  workMoment,
} from "@/modules/ai-actions/presentation/utils/agentWorkDisplay";

interface AgentWorkRowProps {
  work: AgentWork;
  onResend: (workId: string) => void;
  isResending: boolean;
  isResendDisabled: boolean;
}

/** One item of the queue: about whom, what happened, where it stands and, when
 *  it stopped, why. One line of a `ul`. */
export const AgentWorkRow = memo(function AgentWorkRow({
  work,
  onResend,
  isResending,
  isResendDisabled,
}: AgentWorkRowProps) {
  const { t } = useTranslation("aiActions");
  const { subject, status, attempts, error, summary, actions } = work;
  const { types, more } = workEvents(work);
  const moment = workMoment(work);
  const reason = error
    ? t(`agent.queue.stops.${error}`, {
        defaultValue: t(`webhooks:errors.${error}`, {
          defaultValue: t("webhooks:errors.http_error"),
        }),
      })
    : null;

  return (
    <Flex
      as="li"
      align="flex-start"
      justify="space-between"
      gap="3"
      py="3"
      borderTopWidth="1px"
      borderColor="border.subtle"
      _first={{ borderTopWidth: 0 }}
      data-cy="agent-work"
    >
      <Stack gap="1" minW={0}>
        <Flex align="center" gap="2.5" minW={0}>
          <Text fontSize="sm" fontWeight="500" color="text.primary" truncate>
            {t(`agent.queue.subjects.${subject.type}`)}
            {subject.label ? ` · ${subject.label}` : ""}
          </Text>
          <StatusBadge
            flexShrink={0}
            status={WORK_TONES[status]}
            label={t(`agent.queue.statuses.${status}`)}
          />
        </Flex>
        <Text fontSize="xs" color="text.secondary">
          {types.map((type) => t(`webhooks:events.${type}`)).join(" · ")}
          {more > 0 ? ` · ${t("agent.queue.more", { count: more })}` : ""}
        </Text>
        <Text fontSize="xs" color="text.muted">
          {t(moment.key, moment.params)}
          {attempts > 1
            ? ` · ${t("agent.queue.attempts", { count: attempts })}`
            : ""}
          {reason ? ` · ${reason}` : ""}
        </Text>
        {actions.length > 0 ? (
          <Text fontSize="xs" color="text.secondary" lineClamp={2}>
            {t("agent.queue.did", {
              actions: actions
                .map(
                  (action) =>
                    `${action.title} (${t(`statuses.${action.status}`)})`,
                )
                .join(" · "),
            })}
          </Text>
        ) : null}
        {summary ? (
          <Text fontSize="xs" color="text.secondary" lineClamp={2}>
            {t("agent.queue.summary", { summary })}
          </Text>
        ) : null}
      </Stack>
      {work.canResend ? (
        <Button
          variant="outline"
          size="xs"
          flexShrink={0}
          loading={isResending}
          disabled={isResendDisabled}
          onClick={() => onResend(work.id)}
        >
          {t("agent.queue.resend")}
        </Button>
      ) : null}
    </Flex>
  );
});
