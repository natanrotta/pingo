import { memo } from "react";
import { Button, chakra, Flex } from "@chakra-ui/react";
import { AgentAvatar } from "./AgentAvatar";

interface AgentBannerProps {
  /** The agent the chat or the deal is with. */
  agent: { name: string; color: number };
  /** What the agent is doing here. */
  title: string;
  /** What the action changes, or what the agent said. */
  description?: string;
  actionLabel: string;
  onAction: () => void;
  /** The action is being saved. */
  isBusy?: boolean;
  /** `bar` closes a column, over what comes next (the composer); `card` sits
   *  among the fields of a form. */
  variant?: "bar" | "card";
  dataCy?: string;
  actionDataCy?: string;
}

const VARIANTS = {
  bar: { px: { base: 3, md: 6 }, py: "2", borderTopWidth: "1px" },
  card: { px: "3", py: "2", borderWidth: "1px", borderRadius: "lg" },
} as const;

/**
 * An agent holds this chat or this deal: who it is, what that means, and the
 * one action that takes it from the agent.
 */
export const AgentBanner = memo(function AgentBanner({
  agent,
  title,
  description,
  actionLabel,
  onAction,
  isBusy = false,
  variant = "bar",
  dataCy = "agent-banner",
  actionDataCy,
}: AgentBannerProps) {
  return (
    <Flex
      align="center"
      gap="2.5"
      flexShrink={0}
      borderColor="border.subtle"
      bg="bg.muted"
      data-cy={dataCy}
      {...VARIANTS[variant]}
    >
      <AgentAvatar color={agent.color} size={26} />
      <Flex direction="column" flex="1" minW={0} lineHeight="1.4">
        <chakra.span fontSize="sm" fontWeight="600" color="text.primary">
          {title}
        </chakra.span>
        {description ? (
          <chakra.span fontSize="xs" color="text.muted">
            {description}
          </chakra.span>
        ) : null}
      </Flex>
      <Button
        type="button"
        size="xs"
        variant="outline"
        flexShrink={0}
        loading={isBusy}
        onClick={onAction}
        data-cy={actionDataCy}
      >
        {actionLabel}
      </Button>
    </Flex>
  );
});
