import { memo } from "react";
import { Button, type ButtonProps } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

type SaveButtonProps = Pick<ButtonProps, "mt" | "mb" | "flexShrink"> & {
  "data-cy"?: string;
  isDirty: boolean;
  isSaving: boolean;
  label?: string;
  disabled?: boolean;
} & (
    { type?: "button"; onClick: () => void } | { type: "submit"; form?: string }
  );

function SaveButtonComponent({
  isDirty,
  isSaving,
  disabled,
  label,
  ...props
}: SaveButtonProps) {
  const { t } = useTranslation("common");
  const resolvedLabel = label ?? t("actions.save");
  return (
    <Button
      data-cy="save-button"
      size="sm"
      colorPalette="brand"
      loading={isSaving}
      disabled={!isDirty || disabled}
      {...props}
    >
      {resolvedLabel}
    </Button>
  );
}

export const SaveButton = memo(SaveButtonComponent);
