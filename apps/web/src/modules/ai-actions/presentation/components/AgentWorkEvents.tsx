import { Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { CopyButton } from "@/shared/components/ui/CopyButton";
import type { AgentWork } from "@/modules/ai-actions/domain/entities/Agent";

interface AgentWorkEventsProps {
  work: Pick<AgentWork, "id" | "eventTypes" | "eventCount">;
}

/** The same origin in the queue and in an action. Types are distinct and
 *  the event preview is capped, so show the total independently of both. */
export function AgentWorkEvents({ work }: AgentWorkEventsProps) {
  const { t } = useTranslation("aiActions");
  const labels = work.eventTypes.map((type) =>
    type === "action.decided"
      ? t("agent.hears.decision")
      : t(`webhooks:events.${type}`),
  );
  if (work.eventCount > 1) {
    labels.push(t("agent.queue.events", { count: work.eventCount }));
  }
  return (
    <Flex gap="1" align="center" minW={0}>
      <Text fontSize="xs" color="text.secondary">
        {labels.join(" · ")}
      </Text>
      <CopyButton
        size="2xs"
        value={work.id}
        ariaLabel={t("agent.queue.copyId")}
        title={t("agent.queue.copyId")}
      />
    </Flex>
  );
}
