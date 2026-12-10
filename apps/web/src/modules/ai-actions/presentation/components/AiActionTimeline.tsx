import { Box, Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { formatDateTime } from "@/shared/utils/date";
import type { AiActionDetail } from "@/modules/ai-actions/domain/entities/AiAction";
import {
  isApprovalRequest,
  isOpenHandoff,
  timelineStep,
} from "@/modules/ai-actions/presentation/utils/aiActionDisplay";

const DOTS = {
  done: "status.success.fg",
  bad: "status.error.fg",
  now: "status.warning.fg",
} as const;

interface AiActionTimelineProps {
  action: AiActionDetail;
}

/** "Andamento": what happened to the action, the oldest first, and what it
 *  still waits for. */
export function AiActionTimeline({ action }: AiActionTimelineProps) {
  const { t } = useTranslation("aiActions");
  const steps = action.events.map((event) => {
    const step = timelineStep(event, action);
    return {
      id: step.id,
      tone: step.tone as keyof typeof DOTS,
      label: t(step.phrase.key, step.phrase.params),
      at: formatDateTime(step.at),
    };
  });
  if (isApprovalRequest(action) || isOpenHandoff(action)) {
    steps.push({
      id: "waiting",
      tone: "now",
      label: t(
        isOpenHandoff(action)
          ? "timeline.waitingAssume"
          : "timeline.waitingDecision",
      ),
      at: "",
    });
  }

  return (
    <Flex as="ol" direction="column" gap="2.5" data-cy="ai-action-timeline">
      {steps.map((step) => (
        <Flex as="li" key={step.id} align="flex-start" gap="2.5">
          <Box
            aria-hidden
            mt="6px"
            boxSize="7px"
            borderRadius="full"
            flexShrink={0}
            bg={DOTS[step.tone]}
          />
          <Flex direction="column" lineHeight="1.4" minW={0}>
            <Text fontSize="sm">{step.label}</Text>
            {step.at ? (
              <Text fontSize="xs" color="text.muted" textStyle="numeric">
                {step.at}
              </Text>
            ) : null}
          </Flex>
        </Flex>
      ))}
    </Flex>
  );
}
