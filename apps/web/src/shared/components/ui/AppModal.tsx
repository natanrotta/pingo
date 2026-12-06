import { Button, Flex, Stack } from "@chakra-ui/react";
import {
  DialogBody,
  DialogCloseTrigger,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogRoot,
  DialogTitle,
} from "@/components/ui/dialog";
import type { PropsWithChildren, ReactNode } from "react";
import { useTranslation } from "react-i18next";

interface AppModalProps extends PropsWithChildren {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  /** The supporting line under the title. */
  description?: string;
  /** A small logo or glyph before the title (the channel of a new device). */
  titleIcon?: ReactNode;
  /** No footer band: the body itself holds the way forward (a list of
   *  choices that each moves to the next step). */
  hideFooter?: boolean;
  /** v3 dialog sizes. The v2 union also listed "2xl"/"3xl", which v3 has no
   *  recipe for — no call site passed either, so they are dropped rather than
   *  kept as props that silently render at the default size. */
  size?: "xs" | "sm" | "md" | "lg" | "xl" | "cover" | "full";
  borderRadius?: string;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  isPrimaryLoading?: boolean;
  isPrimaryDisabled?: boolean;
  /** A glyph before the primary label (a "+" for a create action). */
  primaryActionIcon?: ReactNode;
  /** The primary button submits this form (`<form id>` in the body), so
   *  Enter in a field submits too; `onPrimaryAction` is then optional. */
  primaryActionFormId?: string;
  /** A glyph before the cancel label (an "×"). */
  cancelActionIcon?: ReactNode;
  /** The card does not clip what hangs past it: a popover of the body (a
   *  select's list) can overflow its bottom edge. */
  allowOverflow?: boolean;
  /** Nothing closes it (X, overlay, Esc, cancel), because what is running must
   *  end here, such as a request that answers with a one-time secret. */
  isLocked?: boolean;
  /** `false`: a click outside and Esc do nothing; only the X and the footer
   *  buttons close it. For a step whose content cannot be shown again (a
   *  one-time secret), so a stray click never loses it. */
  isDismissible?: boolean;
  primaryColorScheme?: string;
  footerLeft?: ReactNode;
  /**
   * Overrides the footer cancel button. By default it just closes the modal;
   * pass an action (e.g. "discard this draft") + label when cancelling means
   * more than closing. The X / overlay close keeps calling `onClose`.
   */
  onCancelAction?: () => void;
  cancelActionLabel?: string;
  isCancelLoading?: boolean;
  /**
   * Chakra scroll strategy. Pass "inside" for tall bodies (long lists) so the
   * body scrolls while the header + footer stay pinned — keeps the CTA visible.
   */
  scrollBehavior?: "inside" | "outside";
}

export function AppModal({
  isOpen,
  onClose,
  title,
  description,
  titleIcon,
  hideFooter = false,
  size,
  borderRadius,
  primaryActionLabel,
  onPrimaryAction,
  isPrimaryLoading,
  isPrimaryDisabled,
  primaryActionIcon,
  primaryActionFormId,
  cancelActionIcon,
  allowOverflow = false,
  isLocked = false,
  isDismissible = true,
  primaryColorScheme = "brand",
  footerLeft,
  onCancelAction,
  cancelActionLabel,
  isCancelLoading,
  scrollBehavior,
  children,
}: AppModalProps) {
  const { t } = useTranslation("common");
  const heading = description ? (
    <Stack gap="0.5" minW={0} pe="8">
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{description}</DialogDescription>
    </Stack>
  ) : (
    <DialogTitle>{title}</DialogTitle>
  );

  return (
    // `onOpenChange` fires for every dismissal route (X, overlay, Esc); routing
    // only the close transition to `onClose` keeps the v2 contract exactly.
    <DialogRoot
      open={isOpen}
      onOpenChange={({ open }) => {
        if (!open && !isLocked) onClose();
      }}
      closeOnInteractOutside={isDismissible}
      closeOnEscape={isDismissible}
      size={size}
      scrollBehavior={scrollBehavior}
      placement="center"
    >
      <DialogContent
        data-cy="app-modal"
        borderRadius={borderRadius}
        mx={{ base: 3, md: 0 }}
        overflow={allowOverflow ? "visible" : undefined}
      >
        <DialogHeader py={description ? "3" : undefined}>
          {titleIcon ? (
            <Flex align="center" gap="2.5" minW={0}>
              <Flex flexShrink={0} aria-hidden>
                {titleIcon}
              </Flex>
              {heading}
            </Flex>
          ) : (
            heading
          )}
        </DialogHeader>
        <DialogCloseTrigger
          aria-label={t("actions.close")}
          disabled={isLocked}
        />
        <DialogBody>{children}</DialogBody>
        {hideFooter ? null : (
          <DialogFooter
            flexDirection={{ base: "column-reverse", sm: "row" }}
            gap={2}
          >
            {footerLeft && <Flex mr="auto">{footerLeft}</Flex>}
            <Button
              data-cy="app-modal-cancel"
              variant="ghost"
              onClick={onCancelAction ?? onClose}
              loading={isCancelLoading}
              disabled={isLocked}
              w={{ base: "full", sm: "auto" }}
            >
              {cancelActionIcon}
              {cancelActionLabel ?? t("actions.cancel")}
            </Button>
            {primaryActionLabel && (onPrimaryAction || primaryActionFormId) ? (
              <Button
                data-cy="app-modal-primary"
                colorPalette={primaryColorScheme}
                type={primaryActionFormId ? "submit" : "button"}
                form={primaryActionFormId}
                onClick={onPrimaryAction}
                loading={isPrimaryLoading}
                disabled={isPrimaryDisabled}
                w={{ base: "full", sm: "auto" }}
              >
                {primaryActionIcon}
                {primaryActionLabel}
              </Button>
            ) : null}
          </DialogFooter>
        )}
      </DialogContent>
    </DialogRoot>
  );
}
