import { useEffect, useState, type ReactNode } from "react";
import { Box, Button } from "@chakra-ui/react";
import {
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogRoot,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslation } from "react-i18next";
import { FormField } from "@/shared/components/forms/FormField";

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title?: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  isLoading?: boolean;
  isDanger?: boolean;
  /** What the user must write before the button works, for what takes a lot
   *  with it and has no way back. Case and outer spaces do not matter. */
  typeToConfirm?: string;
  /** Where the focus goes once it closes, when the element that opened it
   *  is gone (an item of a menu). */
  finalFocusEl?: () => HTMLElement | null;
}

const fold = (text: string) =>
  text.trim().replace(/\s+/g, " ").toLocaleLowerCase();

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel,
  isLoading = false,
  isDanger = true,
  typeToConfirm,
  finalFocusEl,
}: ConfirmDialogProps) {
  const { t } = useTranslation("common");
  const [typed, setTyped] = useState("");
  useEffect(() => setTyped(""), [isOpen, typeToConfirm]);
  const isLockedByText =
    typeToConfirm !== undefined && fold(typed) !== fold(typeToConfirm);

  const resolvedTitle = title ?? t("confirmDialog.defaultTitle");
  const resolvedDescription =
    description ?? t("confirmDialog.defaultDescription");
  const resolvedConfirmLabel = confirmLabel ?? t("actions.confirm");
  const resolvedCancelLabel = cancelLabel ?? t("actions.cancel");

  return (
    // v3 folded AlertDialog into Dialog: `role="alertdialog"` is what makes
    // assistive tech announce it as a decision. `initialFocusEl` replaces v2's
    // `leastDestructiveRef` — focus lands on Cancel, not on the destructive CTA.
    <DialogRoot
      role="alertdialog"
      open={isOpen}
      onOpenChange={({ open }) => {
        if (!open) onClose();
      }}
      placement="center"
      initialFocusEl={() =>
        document.querySelector<HTMLButtonElement>("[data-confirm-cancel]")
      }
      finalFocusEl={finalFocusEl}
    >
      {/* The prototype's confirmation: no header band, the question and its
          consequence in one block, then the footer band. */}
      <DialogContent
        data-cy="confirm-dialog"
        mx={{ base: 4, md: 0 }}
        maxW="420px"
      >
        <DialogHeader borderBottomWidth="0" minH="0" pt="5" pb="0">
          <DialogTitle>{resolvedTitle}</DialogTitle>
        </DialogHeader>
        <DialogBody
          fontSize="sm"
          lineHeight="1.6"
          color="text.secondary"
          pt="1.5"
          pb="4.5"
        >
          {resolvedDescription}
          {typeToConfirm !== undefined ? (
            <Box
              as="form"
              mt="4"
              onSubmit={(event) => {
                event.preventDefault();
                if (!isLockedByText && !isLoading) onConfirm();
              }}
            >
              <FormField
                label={t("confirmDialog.typeToConfirm", {
                  text: typeToConfirm,
                })}
                value={typed}
                onChange={setTyped}
                disabled={isLoading}
                autoComplete="off"
                data-cy="confirm-dialog-text"
              />
            </Box>
          ) : null}
        </DialogBody>
        <DialogFooter gap={2}>
          <Button
            data-confirm-cancel
            data-cy="confirm-dialog-cancel"
            size="sm"
            variant="ghost"
            onClick={onClose}
          >
            {resolvedCancelLabel}
          </Button>
          <Button
            data-cy="confirm-dialog-confirm"
            size="sm"
            // The button recipe paints `solid` with the brand tokens and ignores
            // `colorPalette` (`colorPalette="red"` rendered this green), so the
            // destructive CTA uses the recipe's own `danger` variant. Chakra's
            // generated types don't know the custom variant name.
            variant={(isDanger ? "danger" : "solid") as "solid"}
            onClick={onConfirm}
            loading={isLoading}
            disabled={isLockedByText}
          >
            {resolvedConfirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </DialogRoot>
  );
}
