import { memo } from "react";
import { chakra } from "@chakra-ui/react";
import { AgentAvatar } from "./AgentAvatar";
import { UserAvatar } from "./UserAvatar";

/** Who it is with, as far as the picture goes: an agent has a colour, the
 *  user an illustration (without it, a person on a gray circle). */
export type AssigneeLook =
  | { type: "agent"; color: number }
  | { type: "user"; avatarRef?: string | null }
  | null;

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
 * Who a chat or a deal is with: an agent's eyes on its colour, the user's
 * illustration, or a dashed ring for nobody. The three never look alike.
 */
export const AssigneeAvatar = memo(function AssigneeAvatar({
  assignee,
  name,
  size = 24,
}: AssigneeAvatarProps) {
  if (assignee?.type === "agent") {
    return <AgentAvatar color={assignee.color} name={name} size={size} />;
  }
  if (assignee?.type === "user") {
    return (
      <UserAvatar avatarRef={assignee.avatarRef} name={name} size={size} />
    );
  }
  const side = `${size}px`;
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
      {...(name
        ? ({ role: "img", "aria-label": name } as const)
        : ({ "aria-hidden": true } as const))}
    />
  );
});
