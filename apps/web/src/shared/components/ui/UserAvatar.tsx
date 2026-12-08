import { memo } from "react";
import { chakra, Icon } from "@chakra-ui/react";
import { FiUser } from "@/shared/components/icons";
import { avatarIllustrationUrl } from "@/shared/utils/avatarIllustration";

interface UserAvatarProps {
  /** The user's illustration (`AvatarRef`). Without it, or with one that is
   *  not in the gallery, a person on a gray circle. */
  avatarRef?: string | null;
  /** Read as the image's name; without it the avatar is decoration beside a
   *  name already on screen. */
  name?: string;
  /** Side of the circle, in pixels. */
  size?: number;
}

/**
 * The account's user: the illustration picked in the profile, in a circle.
 * A user has no photo here, so the picture is the same wherever it shows.
 */
export const UserAvatar = memo(function UserAvatar({
  avatarRef,
  name,
  size = 24,
}: UserAvatarProps) {
  const side = `${size}px`;
  const url = avatarIllustrationUrl(avatarRef);
  const label = name
    ? ({ role: "img", "aria-label": name } as const)
    : ({ "aria-hidden": true } as const);
  return (
    <chakra.span
      data-cy="user-avatar"
      display="inline-flex"
      alignItems="center"
      justifyContent="center"
      flexShrink={0}
      boxSize={side}
      borderRadius="full"
      overflow="hidden"
      // An illustration is its own circle; only the glyph needs a ground.
      bg={url ? undefined : "bg.active"}
      color="text.secondary"
      {...label}
    >
      {url ? (
        <chakra.img
          src={url}
          alt=""
          boxSize="full"
          draggable={false}
          data-cy="user-avatar-illustration"
        />
      ) : (
        <Icon boxSize={`${Math.round(size * 0.58)}px`} aria-hidden>
          <FiUser />
        </Icon>
      )}
    </chakra.span>
  );
});
