import { memo } from "react";
import { Flex, Text } from "@chakra-ui/react";
import { AgentAvatar } from "@/shared/components/ui/AgentAvatar";
import type { AiAction } from "@/modules/ai-actions/domain/entities/AiAction";

interface AiActionCellProps {
  action: AiAction;
  /** Side of the agent's avatar, in pixels. */
  avatarSize?: number;
}

/** The first cell of a line of Pendentes or Histórico: the agent's avatar,
 *  what it asked or did, and its name. */
export const AiActionCell = memo(function AiActionCell({
  action,
  avatarSize = 28,
}: AiActionCellProps) {
  return (
    <Flex align="center" gap="3" minW={0}>
      <AgentAvatar color={action.agent.color} size={avatarSize} />
      <Flex direction="column" minW={0} lineHeight="1.35">
        <Text fontSize="sm" fontWeight="500" truncate title={action.title}>
          {action.title}
        </Text>
        <Text fontSize="xs" color="text.muted" truncate>
          {action.agent.name}
        </Text>
      </Flex>
    </Flex>
  );
});
