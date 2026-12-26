import { USER_AVATAR_REFS, type UserAvatarRef } from "@pingo/shared-types";
import { UserAvatar } from "./UserAvatar";
import { AvatarPicker, type AvatarGalleryProps } from "./AvatarPicker";

export function UserAvatarGalleryModal(
  props: AvatarGalleryProps<UserAvatarRef>,
) {
  return (
    <AvatarPicker
      {...props}
      variant="user"
      refs={USER_AVATAR_REFS}
      render={(ref) => <UserAvatar avatarRef={ref} size={52} />}
    />
  );
}
