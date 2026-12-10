import { chakra, Grid } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { USER_AVATAR_REFS, type UserAvatarRef } from "@pingo/shared-types";
import { FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { UserAvatar } from "@/shared/components/ui/UserAvatar";

interface UserAvatarGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The one in use now: marked as pressed, with a ring. */
  selectedRef?: string | null;
  /** Called with a different one; picking the current one only closes. */
  onSelect: (avatarRef: UserAvatarRef) => void;
}

/** "Trocar avatar": the user's own avatars (45 faces), which are not the
 *  contacts' illustrations. One click picks it and closes. */
export function UserAvatarGalleryModal({
  isOpen,
  onClose,
  selectedRef,
  onSelect,
}: UserAvatarGalleryModalProps) {
  const { t } = useTranslation("common");
  const heading = t("avatar.change");

  const choose = (avatarRef: UserAvatarRef) => {
    onClose();
    if (avatarRef !== selectedRef) onSelect(avatarRef);
  };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={heading}
      description={t("avatar.changeDescription")}
      size="xl"
      maxW="880px"
      cancelActionIcon={<FiX aria-hidden />}
    >
      <Grid
        role="group"
        aria-label={heading}
        templateColumns={{
          base: "repeat(5, minmax(0, 1fr))",
          sm: "repeat(6, minmax(0, 1fr))",
          md: "repeat(9, minmax(0, 1fr))",
        }}
        gap="2"
        data-cy="user-avatar-gallery"
      >
        {USER_AVATAR_REFS.map((avatarRef, index) => (
          <chakra.button
            key={avatarRef}
            type="button"
            aria-label={t("avatar.option", { number: index + 1 })}
            aria-pressed={avatarRef === selectedRef}
            aspectRatio="square"
            display="grid"
            placeItems="center"
            borderRadius="xl"
            borderWidth="1px"
            borderColor="border.subtle"
            bg="bg.subtle"
            cursor="pointer"
            transition="transform 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease"
            _hover={{
              transform: "translateY(-2px)",
              borderColor: "border.strong",
            }}
            _focusVisible={{ borderColor: "border.focus", outline: "none" }}
            _pressed={{
              borderColor: "border.brand",
              bg: "bg.brand.subtle",
              boxShadow: "inset 0 0 0 1px {colors.border.brand}",
            }}
            onClick={() => choose(avatarRef)}
            data-cy={`user-avatar-option-${avatarRef}`}
          >
            <UserAvatar avatarRef={avatarRef} size={52} />
          </chakra.button>
        ))}
      </Grid>
    </AppModal>
  );
}
