import { memo } from "react";
import { chakra } from "@chakra-ui/react";
import { agentColorToken } from "@/shared/utils/agentColors";

interface AgentAvatarProps {
  /** The index of the agent's colour (0 to 8). */
  color: number;
  /** The agent's name, read as the image's name; without it the avatar is
   *  decoration beside a name already on screen. */
  name?: string;
  /** Side of the circle, in pixels. */
  size?: number;
}

/**
 * An AI agent: a circle of its colour with two white eyes. It never looks like
 * a person's avatar, so who acted is clear at a glance.
 */
export const AgentAvatar = memo(function AgentAvatar({
  color,
  name,
  size = 28,
}: AgentAvatarProps) {
  return (
    <chakra.svg
      data-cy="agent-avatar"
      viewBox="0 0 64 64"
      width={`${size}px`}
      height={`${size}px`}
      flexShrink={0}
      role={name ? "img" : undefined}
      aria-label={name}
      aria-hidden={name ? undefined : true}
    >
      <chakra.circle cx="32" cy="32" r="32" fill={agentColorToken(color)} />
      <rect
        x="31"
        y="15"
        width="8"
        height="18"
        rx="4"
        fill="white"
        transform="rotate(18 35 24)"
      />
      <rect
        x="44"
        y="15"
        width="8"
        height="18"
        rx="4"
        fill="white"
        transform="rotate(18 48 24)"
      />
    </chakra.svg>
  );
});
