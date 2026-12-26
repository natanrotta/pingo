import { chakra } from "@chakra-ui/react";
import { AVATAR_REFS, type AvatarRef } from "@pingo/shared-types";
import { avatarIllustrationUrl } from "@/shared/utils/avatarIllustration";
import { AvatarPicker, type AvatarGalleryProps } from "./AvatarPicker";

export function AvatarGalleryModal(props: AvatarGalleryProps<AvatarRef>) {
  return (
    <AvatarPicker
      {...props}
      variant="contact"
      refs={AVATAR_REFS}
      render={(ref) => (
        <chakra.img
          src={avatarIllustrationUrl(ref) ?? undefined}
          alt=""
          boxSize="full"
          draggable={false}
        />
      )}
    />
  );
}
