import { chakra, Icon } from "@chakra-ui/react";
import type { AuthUser } from "@/modules/auth";
import { FiEdit2 } from "@/shared/components/icons";
import { UserAvatar } from "@/shared/components/ui/UserAvatar";

interface ProfileAvatarProps {
  user: AuthUser;
  size?: number;
}

/**
 * The user's avatar on the profile, on a white ring, with a small blue pencil
 * on its edge: the "Trocar avatar" beside it opens the gallery.
 */
export function ProfileAvatar({ user, size = 104 }: ProfileAvatarProps) {
  return (
    <chakra.span
      position="relative"
      display="inline-flex"
      flexShrink={0}
      borderRadius="full"
      bg="bg.surface"
      p="1.5"
      boxShadow="md"
    >
      <UserAvatar avatarRef={user.avatarRef} size={size} />
      <chakra.span
        aria-hidden
        position="absolute"
        right="1"
        bottom="1"
        boxSize="26px"
        display="grid"
        placeItems="center"
        borderRadius="full"
        bg="bg.brand.solid"
        color="text.onBrand"
        boxShadow="0 0 0 2px {colors.bg.surface}"
      >
        <Icon boxSize="3">
          <FiEdit2 />
        </Icon>
      </chakra.span>
    </chakra.span>
  );
}
