import { chakra, Grid } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { AVATAR_REFS, type AvatarRef } from "@pingo/shared-types";
import { FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { avatarIllustrationUrl } from "@/shared/utils/avatarIllustration";

interface AvatarGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The one the contact has now: marked as pressed. */
  selectedRef?: string | null;
  /** Called with a different one; picking the current one only closes. */
  onSelect: (avatarRef: AvatarRef) => void;
}

/** The illustrations a contact can show in place of a photo: one click
 *  picks it and closes. */
export function AvatarGalleryModal({
  isOpen,
  onClose,
  selectedRef,
  onSelect,
}: AvatarGalleryModalProps) {
  const { t } = useTranslation("common");

  const choose = (avatarRef: AvatarRef) => {
    onClose();
    if (avatarRef !== selectedRef) onSelect(avatarRef);
  };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t("avatar.chooseTitle")}
      description={t("avatar.chooseDescription")}
      size="lg"
      cancelActionIcon={<FiX aria-hidden />}
    >
      <Grid
        role="group"
        aria-label={t("avatar.chooseTitle")}
        templateColumns={{ base: "repeat(6, 1fr)", sm: "repeat(8, 1fr)" }}
        gap="1"
        data-cy="avatar-gallery"
      >
        {AVATAR_REFS.map((avatarRef, index) => (
          <chakra.button
            key={avatarRef}
            type="button"
            aria-label={t("avatar.option", { number: index + 1 })}
            aria-pressed={avatarRef === selectedRef}
            aspectRatio="square"
            p="1"
            borderRadius="lg"
            borderWidth="2px"
            borderColor="transparent"
            cursor="pointer"
            transition="background 0.15s ease, border-color 0.15s ease"
            _hover={{ bg: "bg.hover" }}
            _focusVisible={{ borderColor: "border.focus", outline: "none" }}
            _pressed={{
              borderColor: "border.brand",
              bg: "bg.brand.subtle",
              boxShadow: "inset 0 0 0 1px {colors.border.brand}",
            }}
            onClick={() => choose(avatarRef)}
            data-cy={`avatar-option-${avatarRef}`}
          >
            <chakra.img
              src={avatarIllustrationUrl(avatarRef) ?? undefined}
              alt=""
              boxSize="full"
              draggable={false}
            />
          </chakra.button>
        ))}
      </Grid>
    </AppModal>
  );
}
