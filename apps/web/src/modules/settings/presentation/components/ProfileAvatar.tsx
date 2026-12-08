import { useState } from "react";
import { chakra, Icon, Spinner } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { AuthUser } from "@/modules/auth";
import { FiRefreshCw } from "@/shared/components/icons";
import { AvatarGalleryModal } from "@/shared/components/ui/AvatarGalleryModal";
import { UserAvatar } from "@/shared/components/ui/UserAvatar";
import { useSaveAvatar } from "@/modules/settings/presentation/hooks/useProfile";

interface ProfileAvatarProps {
  user: AuthUser;
}

/**
 * The user's illustration, with a round button on its edge that opens the
 * gallery ("Trocar avatar"). A pick is saved at once, apart from the panel's
 * Save; the button stays in place and focused while it saves.
 */
export function ProfileAvatar({ user }: ProfileAvatarProps) {
  const { t } = useTranslation("settings");
  const save = useSaveAvatar();
  const [isOpen, setIsOpen] = useState(false);
  const isBusy = save.isPending;

  return (
    <chakra.span position="relative" display="inline-flex" flexShrink={0}>
      <UserAvatar avatarRef={user.avatarRef} size={72} />
      {/* `aria-disabled`, not `disabled`: a disabled button drops focus. */}
      <chakra.button
        type="button"
        position="absolute"
        right="-4px"
        bottom="-2px"
        boxSize="24px"
        display="grid"
        placeItems="center"
        borderRadius="full"
        bg="bg.brand.solid"
        color="text.onBrand"
        boxShadow="0 0 0 2px {colors.bg.surface}"
        cursor={isBusy ? "progress" : "pointer"}
        transition="background-color 150ms ease"
        _hover={{ bg: "bg.brand.solid-hover" }}
        _focusVisible={{
          outline: "2px solid",
          outlineColor: "border.focus",
          outlineOffset: "2px",
        }}
        aria-label={t("profile.avatar.change")}
        title={t("profile.avatar.change")}
        aria-haspopup="dialog"
        aria-busy={isBusy}
        aria-disabled={isBusy || undefined}
        onClick={() => {
          if (!isBusy) setIsOpen(true);
        }}
        data-cy="profile-avatar-change"
      >
        {isBusy ? (
          <Spinner size="xs" />
        ) : (
          <Icon boxSize="3" aria-hidden>
            <FiRefreshCw />
          </Icon>
        )}
      </chakra.button>
      <AvatarGalleryModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        selectedRef={user.avatarRef}
        title={t("profile.avatar.change")}
        description={t("profile.avatar.description")}
        onSelect={save.mutate}
      />
    </chakra.span>
  );
}
