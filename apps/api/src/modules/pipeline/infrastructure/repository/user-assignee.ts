import type { AssigneeDTO, UserAvatarRef } from "@pingo/shared-types";

/** A member as the one something is with. */
export const userAssignee = ({
  id,
  name,
  avatar_ref,
}: {
  id: string;
  name: string;
  avatar_ref: string | null;
}): AssigneeDTO => ({
  type: "user",
  id,
  name,
  // `user_avatar_ref_chk` keeps it in the list.
  avatarRef: avatar_ref as UserAvatarRef,
});
