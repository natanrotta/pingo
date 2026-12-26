import { Box, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { AiActionDetail } from "@/modules/ai-actions/domain/entities/AiAction";
import { AgentWorkTrace } from "./AgentWorkTrace";
import { AgentWorkEvents } from "@/modules/ai-actions/presentation/components/AgentWorkEvents";

interface AiActionWorkProps {
  agentId?: string | undefined;
  work: NonNullable<AiActionDetail["work"]>;
}

/** What woke the agent: the work of its queue this action answers. */
export function AiActionWork({ work, agentId }: AiActionWorkProps) {
  const { t } = useTranslation("aiActions");
  const { subject } = work;

  return (
    <Box data-cy="ai-action-work">
      <Text fontSize="sm" lineHeight="1.55">
        {t(`agent.queue.subjects.${subject.type}`)}
        {subject.label ? ` · ${subject.label}` : ""}
      </Text>
      <AgentWorkEvents work={work} />
      {agentId ? <AgentWorkTrace agentId={agentId} work={work} /> : null}
    </Box>
  );
}
