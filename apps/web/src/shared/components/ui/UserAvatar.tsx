import { memo } from "react";
import { chakra, Icon } from "@chakra-ui/react";
import { FiUser } from "@/shared/components/icons";
import { userAvatarUrl } from "@/shared/utils/userAvatarImage";

interface UserAvatarProps {
  /** The user's avatar (`UserAvatarRef`). Without it, or with one that is
   *  not in the gallery, a person on a gray circle. */
  avatarRef?: string | null;
  /** Read as the image's name; without it the avatar is decoration beside a
   *  name already on screen. */
  name?: string;
  /** Side of the picture, in pixels. */
  size?: number;
}

/**
 * The account's user: the face picked in the profile, with no ground and no
 * frame. It is neither a contact's illustration nor an agent's circle, so a
 * person is told apart at a glance. A user has no photo: this picture is the
 * same wherever the user shows.
 */
export const UserAvatar = memo(function UserAvatar({
  avatarRef,
  name,
  size = 24,
}: UserAvatarProps) {
  const side = `${size}px`;
  const url = userAvatarUrl(avatarRef);
  const label = name
    ? ({ role: "img", "aria-label": name } as const)
    : ({ "aria-hidden": true } as const);
  return (
    <chakra.span
      data-cy="user-avatar"
      data-avatar-ref={url ? avatarRef : undefined}
      display="inline-flex"
      alignItems="center"
      justifyContent="center"
      flexShrink={0}
      boxSize={side}
      borderRadius="full"
      // The face is its own shape; only the glyph needs a ground.
      bg={url ? undefined : "bg.active"}
      color="text.secondary"
      {...label}
    >
      {url ? (
        <chakra.img
          src={url}
          alt=""
          boxSize="full"
          objectFit="contain"
          loading="lazy"
          decoding="async"
          draggable={false}
        />
      ) : (
        <Icon boxSize={`${Math.round(size * 0.58)}px`} aria-hidden>
          <FiUser />
        </Icon>
      )}
    </chakra.span>
  );
});
