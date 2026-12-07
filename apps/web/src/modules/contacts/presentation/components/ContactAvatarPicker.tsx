import { useState } from "react";
import { chakra, Flex, Icon } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FiEdit2 } from "@/shared/components/icons";
import { AvatarGalleryModal } from "@/shared/components/ui/AvatarGalleryModal";
import { ChatAvatar } from "@/shared/components/ui/ChatAvatar";

interface ContactAvatarPickerProps {
  name: string;
  /** The contact's photo, which shows over the illustration. */
  src?: string | null;
  avatarRef: string;
  onChange: (avatarRef: string) => void;
}

/** The contact's picture, which opens the gallery of illustrations. */
export function ContactAvatarPicker({
  name,
  src,
  avatarRef,
  onChange,
}: ContactAvatarPickerProps) {
  const { t } = useTranslation("common");
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <chakra.button
        type="button"
        position="relative"
        flexShrink={0}
        borderRadius="full"
        cursor="pointer"
        _focusVisible={{ outline: "2px solid {colors.border.focus}" }}
        aria-label={t("avatar.change")}
        title={t("avatar.change")}
        onClick={() => setIsOpen(true)}
        data-cy="contact-avatar-picker"
      >
        <ChatAvatar name={name} src={src} avatarRef={avatarRef} size="lg" />
        <Flex
          position="absolute"
          right="-2px"
          bottom="-2px"
          boxSize="20px"
          borderRadius="full"
          bg="bg.surface"
          color="text.secondary"
          borderWidth="1px"
          borderColor="border.subtle"
          align="center"
          justify="center"
          aria-hidden
        >
          <Icon boxSize={2.5}>
            <FiEdit2 />
          </Icon>
        </Flex>
      </chakra.button>
      <AvatarGalleryModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        selectedRef={avatarRef}
        onSelect={onChange}
      />
    </>
  );
}
