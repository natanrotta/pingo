import type { ReactNode } from "react";
import { chakra, Grid } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FiX } from "@/shared/components/icons";
import { AppModal } from "./AppModal";

export interface AvatarGalleryProps<T extends string> {
  isOpen: boolean;
  onClose: () => void;
  selectedRef?: string | null;
  onSelect: (avatarRef: T) => void;
}

interface AvatarPickerProps<T extends string> extends AvatarGalleryProps<T> {
  refs: readonly T[];
  variant: "user" | "contact";
  render: (ref: T) => ReactNode;
}

/** Both galleries close before notifying the caller, and ignore the current selection. */
export function AvatarPicker<T extends string>({
  isOpen,
  onClose,
  selectedRef,
  onSelect,
  variant,
  refs,
  render,
}: AvatarPickerProps<T>) {
  const { t } = useTranslation("common");
  const user = variant === "user";
  const heading = t(user ? "avatar.change" : "avatar.chooseTitle");
  const prefix = user ? "user-avatar" : "avatar";
  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={heading}
      description={t(
        user ? "avatar.changeDescription" : "avatar.chooseDescription",
      )}
      size={user ? "xl" : "lg"}
      maxW={user ? "880px" : undefined}
      cancelActionIcon={<FiX aria-hidden />}
    >
      <Grid
        role="group"
        aria-label={heading}
        templateColumns={
          user
            ? {
                base: "repeat(5, minmax(0, 1fr))",
                sm: "repeat(6, minmax(0, 1fr))",
                md: "repeat(9, minmax(0, 1fr))",
              }
            : { base: "repeat(6, 1fr)", sm: "repeat(8, 1fr)" }
        }
        gap={user ? "2" : "1"}
        data-cy={`${prefix}-gallery`}
      >
        {refs.map((ref, index) => (
          <chakra.button
            key={ref}
            type="button"
            aria-label={t("avatar.option", { number: index + 1 })}
            aria-pressed={ref === selectedRef}
            aspectRatio="square"
            {...(user
              ? {
                  display: "grid",
                  placeItems: "center",
                  borderRadius: "xl",
                  borderWidth: "1px",
                  borderColor: "border.subtle",
                  bg: "bg.subtle",
                  transition:
                    "transform 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease",
                  _hover: {
                    transform: "translateY(-2px)",
                    borderColor: "border.strong",
                  },
                }
              : {
                  p: "1",
                  borderRadius: "lg",
                  borderWidth: "2px",
                  borderColor: "transparent",
                  transition: "background 0.15s ease, border-color 0.15s ease",
                  _hover: { bg: "bg.hover" },
                })}
            cursor="pointer"
            _focusVisible={{ borderColor: "border.focus", outline: "none" }}
            _pressed={{
              borderColor: "border.brand",
              bg: "bg.brand.subtle",
              boxShadow: "inset 0 0 0 1px {colors.border.brand}",
            }}
            onClick={() => {
              onClose();
              if (ref !== selectedRef) onSelect(ref);
            }}
            data-cy={`${prefix}-option-${ref}`}
          >
            {render(ref)}
          </chakra.button>
        ))}
      </Grid>
    </AppModal>
  );
}
