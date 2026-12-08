import { memo, useId } from "react";
import { chakra, Icon } from "@chakra-ui/react";
import { FiUser } from "@/shared/components/icons";
import { userAvatarArt } from "@/shared/utils/userAvatarArt";

interface UserAvatarProps {
  /** The user's avatar (`UserAvatarRef`). Without it, or with one that is
   *  not in the gallery, a person on a gray circle. */
  avatarRef?: string | null;
  /** Read as the image's name; without it the avatar is decoration beside a
   *  name already on screen. */
  name?: string;
  /** Side of the drawing, in pixels. */
  size?: number;
}

/**
 * The account's user: a shape of its own, a pattern in two colours and two
 * round eyes. It is neither a contact's illustration nor an agent's plain
 * circle, so a person is told apart at a glance. A user has no photo here, so
 * the picture is the same wherever it shows.
 */
export const UserAvatar = memo(function UserAvatar({
  avatarRef,
  name,
  size = 24,
}: UserAvatarProps) {
  const clipId = useId();
  const side = `${size}px`;
  const art = userAvatarArt(avatarRef);
  const label = name
    ? ({ role: "img", "aria-label": name } as const)
    : ({ "aria-hidden": true } as const);

  if (!art) {
    return (
      <chakra.span
        data-cy="user-avatar"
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
  }

  return (
    <chakra.svg
      data-cy="user-avatar"
      data-avatar-ref={avatarRef}
      viewBox="0 0 64 64"
      width={side}
      height={side}
      flexShrink={0}
      display="block"
      {...label}
    >
      <defs>
        <clipPath id={clipId}>
          <path d={art.shape} />
        </clipPath>
      </defs>
      <chakra.path d={art.shape} fill={art.ground} />
      {/* The attribute, on a plain group: on a Chakra element `clipPath` is
          the CSS property. */}
      <g clipPath={`url(#${clipId})`}>
        <chakra.path
          d={art.pattern}
          fill="none"
          stroke={art.ink}
          strokeWidth={art.patternWidth}
          strokeLinecap={art.patternCap}
        />
      </g>
      <chakra.path
        d={art.eyes}
        fill="userAvatar.eye"
        stroke="userAvatar.pupil"
        strokeWidth="1.6"
      />
      <chakra.path d={art.pupils} fill="userAvatar.pupil" />
    </chakra.svg>
  );
});
