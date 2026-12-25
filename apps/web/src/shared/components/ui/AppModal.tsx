import { Button, Flex, Stack, type ConditionalValue } from "@chakra-ui/react";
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
import { useRef, type PropsWithChildren, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

function isFormInput(input: HTMLInputElement) {
  return (
    ["text", "email", "tel", "url", "password", "number"].includes(
      input.type,
    ) &&
    !input.matches(":disabled") &&
    !input.readOnly &&
    !input.closest(
      '[hidden], [inert], [aria-hidden="true"], [role="combobox"], [data-scope="popover"]',
    )
  );
}

type ModalSize = "xs" | "sm" | "md" | "lg" | "xl" | "cover" | "full";

/** The least height of each size: a modal keeps its size from one step or
 *  state to the next (loading, empty, a short list), instead of jumping. */
const MIN_HEIGHT: Record<ModalSize, string> = {
  xs: "0",
  sm: "240px",
  md: "360px",
  lg: "480px",
  xl: "560px",
  cover: "560px",
  full: "100dvh",
};

/** The most height of every modal: past it the body scrolls, and the header
 *  and the footer stay in view. */
const MAX_HEIGHT = "min(760px, calc(100dvh - 4rem))";

interface AppModalProps extends PropsWithChildren {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  /** The supporting line under the title. */
  description?: string;
  /** A small logo or glyph before the title (the channel of a new device). */
  titleIcon?: ReactNode;
  /** A word right after the title, on its line: the state of what it shows. */
  titleAfter?: ReactNode;
  /** Buttons at the end of the header, before the ×: what the modal's
   *  subject can do (pause, cancel). */
  headerActions?: ReactNode;
  /** The body has no padding of its own: it lays out its own columns or
   *  bands edge to edge. */
  isBodyFlush?: boolean;
  /** The body is a column its content fills to the bottom: a panel that pins
   *  its own footer (a list over its pages). */
  isBodyFill?: boolean;
  /** No footer band: the body itself holds the way forward (a list of
   *  choices that each moves to the next step). */
  hideFooter?: boolean;
  /** v3 dialog sizes. The v2 union also listed "2xl"/"3xl", which v3 has no
   *  recipe for — no call site passed either, so they are dropped rather than
   *  kept as props that silently render at the default size. */
  size?: ModalSize;
  /** A width between the sizes, for a workspace that wants more room than
   *  "xl" and less than "cover" (an editor beside its preview). */
  maxW?: string;
  /** A fixed height: the body fills it and lays out its own scrolling. */
  height?: ConditionalValue<string>;
  /** It has tabs: it takes its most height in every one of them, so going
   *  from tab to tab never resizes it (the body scrolls past it). */
  isTabbed?: boolean;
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
  /** Creation dialogs without a native form can opt into Enter to save. */
  submitOnEnter?: boolean;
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
  titleAfter,
  headerActions,
  isBodyFlush = false,
  isBodyFill = false,
  hideFooter = false,
  size,
  maxW,
  height,
  isTabbed = false,
  borderRadius,
  primaryActionLabel,
  onPrimaryAction,
  isPrimaryLoading,
  isPrimaryDisabled,
  primaryActionIcon,
  primaryActionFormId,
  submitOnEnter = false,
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
  const body = useRef<HTMLDivElement>(null);
  const initialFocus = () =>
    Array.from(body.current?.querySelectorAll("input") ?? []).find(
      isFormInput,
    ) ?? null;
  const titleLine = titleAfter ? (
    <Flex align="center" gap="2.5" minW={0} wrap="wrap">
      <DialogTitle>{title}</DialogTitle>
      {titleAfter}
    </Flex>
  ) : (
    <DialogTitle>{title}</DialogTitle>
  );
  const heading = description ? (
    <Stack gap="1" minW={0} pe="8">
      {titleLine}
      <DialogDescription>{description}</DialogDescription>
    </Stack>
  ) : (
    titleLine
  );
  const withIcon = titleIcon ? (
    <Flex align="center" gap="3" minW={0}>
      <Flex flexShrink={0} aria-hidden>
        {titleIcon}
      </Flex>
      {heading}
    </Flex>
  ) : (
    heading
  );

  return (
    // `onOpenChange` fires for every dismissal route (X, overlay, Esc); routing
    // only the close transition to `onClose` keeps the v2 contract exactly.
    <DialogRoot
      open={isOpen}
      initialFocusEl={
        primaryActionFormId || submitOnEnter ? initialFocus : undefined
      }
      // Moving focus between stacked dialogs must not dismiss the underlying form.
      onFocusOutside={(event) => {
        const target = event.detail.originalEvent.target;
        if (target instanceof Element && target.closest('[role="dialog"]')) {
          event.preventDefault();
        }
      }}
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
        maxW={maxW}
        h={height}
        minH={
          height
            ? undefined
            : isTabbed
              ? MAX_HEIGHT
              : `min(${MIN_HEIGHT[size ?? "md"]}, ${MAX_HEIGHT})`
        }
        maxH={height ? undefined : size === "full" ? undefined : MAX_HEIGHT}
        mx={{ base: 3, md: 0 }}
        overflow={allowOverflow ? "visible" : undefined}
      >
        {/* Two lines (title and description) get the band's own air above and
            below; a title alone sits in the band's minimum height. */}
        <DialogHeader py={description ? "4" : undefined}>
          {headerActions ? (
            <Flex
              align="center"
              justify="space-between"
              gap="3"
              pe="10"
              w="full"
              wrap="wrap"
            >
              {withIcon}
              <Flex align="center" gap="2" flexShrink={0}>
                {headerActions}
              </Flex>
            </Flex>
          ) : (
            withIcon
          )}
        </DialogHeader>
        <DialogCloseTrigger
          // Centred on the taller two-line header.
          top={description ? "6" : undefined}
          aria-label={t("actions.close")}
          disabled={isLocked}
        />
        <DialogBody
          ref={body}
          onKeyDown={(event) => {
            const input = event.target;
            if (
              !submitOnEnter ||
              event.key !== "Enter" ||
              event.defaultPrevented ||
              event.nativeEvent.isComposing ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey ||
              event.shiftKey ||
              !(input instanceof HTMLInputElement) ||
              input.form ||
              !event.currentTarget.contains(input) ||
              !isFormInput(input) ||
              input.hasAttribute("data-search-input")
            )
              return;
            event.preventDefault();
            if (
              !event.repeat &&
              !isLocked &&
              !isPrimaryDisabled &&
              !isPrimaryLoading
            ) {
              onPrimaryAction?.();
            }
          }}
          p={isBodyFlush ? "0" : undefined}
          flex="1"
          minH="0"
          display={isBodyFill ? "flex" : undefined}
          flexDirection={isBodyFill ? "column" : undefined}
          overflowY={allowOverflow ? undefined : "auto"}
        >
          {children}
        </DialogBody>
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
                // A plain button that becomes a form's submit (a modal whose
                // view changes on this click) is a new element: the same one
                // would turn into a submit while the click is still on it,
                // and the browser would submit the form it just opened.
                key={
                  primaryActionFormId
                    ? `submit:${primaryActionFormId}`
                    : "action"
                }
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
