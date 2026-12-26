import { Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { AiActionDetail } from "@/modules/ai-actions/domain/entities/AiAction";
import { workEvents } from "@/modules/ai-actions/presentation/utils/agentWorkDisplay";

interface AiActionWorkProps {
  work: NonNullable<AiActionDetail["work"]>;
}

/** What woke the agent: the work of its queue this action answers. */
export function AiActionWork({ work }: AiActionWorkProps) {
  const { t } = useTranslation("aiActions");
  const { subject } = work;
  const { types, more } = workEvents(work);

  return (
    <Text fontSize="sm" lineHeight="1.55" data-cy="ai-action-work">
      {t(`agent.queue.subjects.${subject.type}`)}
      {subject.label ? ` · ${subject.label}` : ""}
      <Text as="span" display="block" fontSize="xs" color="text.secondary">
        {types.map((type) => t(`webhooks:events.${type}`)).join(" · ")}
        {more > 0 ? ` · ${t("agent.queue.more", { count: more })}` : ""}
      </Text>
    </Text>
  );
}
