import {
  type ClipboardEvent,
  type ComponentType,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Box, chakra, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  FiBold,
  FiItalic,
  FiList,
  FiListOrdered,
  FiStrikethrough,
  FiUnderline,
} from "@/shared/components/icons";
import { richTextValue, sanitizeRichText } from "@/shared/utils/richText";

type Command =
  | "bold"
  | "italic"
  | "underline"
  | "strikeThrough"
  | "insertUnorderedList"
  | "insertOrderedList";

const TOOLS: ReadonlyArray<{
  command: Command;
  icon: ComponentType;
  key: string;
}> = [
  { command: "bold", icon: FiBold, key: "bold" },
  { command: "italic", icon: FiItalic, key: "italic" },
  { command: "underline", icon: FiUnderline, key: "underline" },
  { command: "strikeThrough", icon: FiStrikethrough, key: "strike" },
  { command: "insertUnorderedList", icon: FiList, key: "bulletList" },
  { command: "insertOrderedList", icon: FiListOrdered, key: "orderedList" },
];

interface RichTextFieldProps {
  label: string;
  /** Clean HTML, or `null` when empty. */
  value: string | null;
  onChange: (html: string | null) => void;
  placeholder?: string;
  /** The longest HTML it may hold; past it, the field says so. */
  maxLength?: number;
  /** The text left the field (the drawer saves then). */
  onBlur?: () => void;
  minH?: string;
  "data-cy"?: string;
}

/**
 * Text with a few marks (bold, italic, underline, strike, lists): a toolbar
 * over the text, the usual shortcuts (⌘B, ⌘I, ⌘U) and a paste that keeps the
 * words only. What it holds is always cut to those marks (`sanitizeRichText`).
 */
export function RichTextField({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  onBlur,
  minH = "28",
  "data-cy": dataCy,
}: RichTextFieldProps) {
  const { t } = useTranslation("common");
  const labelId = useId();
  const node = useRef<HTMLDivElement | null>(null);
  /** The HTML the editor last sent: an echo of it is not written back. */
  const sent = useRef<string | null | undefined>(undefined);
  const [active, setActive] = useState<ReadonlySet<Command>>(new Set());
  const [isEmpty, setEmpty] = useState(!value);
  const isTooLong = maxLength !== undefined && (value?.length ?? 0) > maxLength;

  // A value from outside (another deal, a save that came back) is drawn;
  // the one being typed is left alone, so the caret stays where it is.
  useLayoutEffect(() => {
    const element = node.current;
    if (!element || value === sent.current) return;
    sent.current = value;
    element.innerHTML = value ? sanitizeRichText(value) : "";
    setEmpty(!value);
  }, [value]);

  const readMarks = useCallback(() => {
    const element = node.current;
    const selection = document.getSelection();
    if (
      !element ||
      !selection?.anchorNode ||
      !element.contains(selection.anchorNode)
    )
      return;
    setActive(
      new Set(
        TOOLS.filter(({ command }) => {
          try {
            return document.queryCommandState(command);
          } catch {
            return false;
          }
        }).map(({ command }) => command),
      ),
    );
  }, []);

  useEffect(() => {
    document.addEventListener("selectionchange", readMarks);
    return () => document.removeEventListener("selectionchange", readMarks);
  }, [readMarks]);

  const emit = () => {
    const element = node.current;
    if (!element) return;
    const next = richTextValue(element.innerHTML);
    setEmpty(next === null);
    sent.current = next;
    onChange(next);
  };

  const run = (command: Command) => {
    node.current?.focus();
    // `execCommand` is old but every browser still keeps it for editable
    // text; it is what puts the mark where the caret is.
    document.execCommand(command);
    emit();
    readMarks();
  };

  const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    document.execCommand(
      "insertText",
      false,
      event.clipboardData.getData("text/plain"),
    );
  };

  return (
    <Stack gap="1.5" minW={0}>
      <Text
        id={labelId}
        fontSize="sm"
        fontWeight="medium"
        color="text.secondary"
      >
        {label}
      </Text>
      <Box
        borderWidth="1px"
        borderColor={isTooLong ? "status.error.fg" : "border.default"}
        borderRadius="xl"
        bg="bg.surface"
        overflow="hidden"
        transition="border-color 0.15s, box-shadow 0.15s"
        _hover={{ borderColor: "border.strong" }}
        _focusWithin={{
          borderColor: "border.strong",
          boxShadow: "0 0 0 3px {colors.border.subtle}",
        }}
        data-cy={dataCy}
      >
        <Flex
          role="toolbar"
          aria-label={t("richText.toolbar")}
          gap="0.5"
          px="1.5"
          py="1"
          borderBottomWidth="1px"
          borderColor="border.subtle"
          bg="bg.subtle"
        >
          {TOOLS.map(({ command, icon: Glyph, key }) => {
            const isOn = active.has(command);
            return (
              <chakra.button
                key={command}
                type="button"
                aria-label={t(`richText.${key}`)}
                aria-pressed={isOn}
                title={t(`richText.${key}`)}
                display="inline-flex"
                alignItems="center"
                justifyContent="center"
                boxSize="7"
                borderRadius="md"
                color={isOn ? "text.primary" : "text.muted"}
                bg={isOn ? "bg.emphasized" : undefined}
                _hover={{ bg: "bg.muted", color: "text.primary" }}
                _focusVisible={{
                  outline: "2px solid",
                  outlineColor: "border.focus",
                }}
                // Keeps the text's selection: the mark goes on it.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => run(command)}
              >
                <Glyph aria-hidden />
              </chakra.button>
            );
          })}
        </Flex>
        <Box position="relative">
          {isEmpty && placeholder ? (
            <Text
              aria-hidden
              position="absolute"
              top="2.5"
              insetInline="3.5"
              fontSize="sm"
              color="text.muted"
              pointerEvents="none"
              truncate
            >
              {placeholder}
            </Text>
          ) : null}
          <Box
            ref={node}
            role="textbox"
            aria-multiline="true"
            aria-labelledby={labelId}
            aria-invalid={isTooLong || undefined}
            contentEditable
            suppressContentEditableWarning
            minH={minH}
            maxH="72"
            overflowY="auto"
            px="3.5"
            py="2.5"
            fontSize="sm"
            lineHeight="1.6"
            color="text.primary"
            outline="none"
            onInput={emit}
            onPaste={onPaste}
            onBlur={onBlur}
            css={RICH_TEXT_CSS}
          />
        </Box>
      </Box>
      {isTooLong ? (
        <Text fontSize="xs" color="status.error.fg" role="alert">
          {t("richText.tooLong")}
        </Text>
      ) : null}
    </Stack>
  );
}

/** How the marks read, here and wherever the text is shown. */
const RICH_TEXT_CSS = {
  "& p": { margin: 0 },
  "& p + p": { marginTop: "0.5em" },
  "& ul, & ol": { paddingInlineStart: "1.4em", margin: "0.25em 0" },
  "& ul": { listStyleType: "disc" },
  "& ol": { listStyleType: "decimal" },
  "& a": { color: "text.primary", textDecoration: "underline" },
} as const;
