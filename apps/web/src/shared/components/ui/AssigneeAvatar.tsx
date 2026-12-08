import { memo } from "react";
import { chakra, Icon } from "@chakra-ui/react";
import { FiUser } from "@/shared/components/icons";
import { AgentAvatar } from "./AgentAvatar";

/** Who it is with, as far as the picture goes: an agent has a colour. */
export type AssigneeLook =
  { type: "agent"; color: number } | { type: "user" } | null;

interface AssigneeAvatarProps {
  /** `null` is nobody. */
  assignee: AssigneeLook;
  /** Read as the image's name; without it the avatar is decoration beside a
   *  name already on screen. */
  name?: string;
  /** Side of the circle, in pixels. */
  size?: number;
}

/**
 * Who a chat or a deal is with: an agent's eyes on its colour, a person on a
 * gray circle, or a dashed ring for nobody. The three never look alike.
 */
export const AssigneeAvatar = memo(function AssigneeAvatar({
  assignee,
  name,
  size = 24,
}: AssigneeAvatarProps) {
  if (assignee?.type === "agent") {
    return <AgentAvatar color={assignee.color} name={name} size={size} />;
  }
  const side = `${size}px`;
  const label = name
    ? ({ role: "img", "aria-label": name } as const)
    : ({ "aria-hidden": true } as const);
  if (assignee === null) {
    return (
      <chakra.span
        data-cy="assignee-avatar-none"
        display="inline-flex"
        flexShrink={0}
        boxSize={side}
        borderRadius="full"
        borderWidth="1.5px"
        borderStyle="dashed"
        borderColor="border.default"
        {...label}
      />
    );
  }
  return (
    <chakra.span
      data-cy="assignee-avatar-user"
      display="inline-flex"
      alignItems="center"
      justifyContent="center"
      flexShrink={0}
      boxSize={side}
      borderRadius="full"
      bg="bg.active"
      color="text.secondary"
      {...label}
    >
      <Icon boxSize={`${Math.round(size * 0.58)}px`} aria-hidden>
        <FiUser />
      </Icon>
    </chakra.span>
  );
});
