import { FieldError } from "@/shared/components/forms/FieldError";
import { type ComponentType, useEffect, useId, useRef } from "react";
import { Box, chakra, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import Placeholder from "@tiptap/extension-placeholder";
import {
  type Editor,
  EditorContent,
  useEditor,
  useEditorState,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  FiBold,
  FiItalic,
  FiList,
  FiListOrdered,
  FiStrikethrough,
  FiUnderline,
} from "@/shared/components/icons";
import { richTextValue, sanitizeRichText } from "@/shared/utils/richText";

type Mark =
  "bold" | "italic" | "underline" | "strike" | "bulletList" | "orderedList";

const TOOLS: ReadonlyArray<{
  mark: Mark;
  icon: ComponentType;
  run: (editor: Editor) => void;
}> = [
  {
    mark: "bold",
    icon: FiBold,
    run: (editor) => editor.chain().focus().toggleBold().run(),
  },
  {
    mark: "italic",
    icon: FiItalic,
    run: (editor) => editor.chain().focus().toggleItalic().run(),
  },
  {
    mark: "underline",
    icon: FiUnderline,
    run: (editor) => editor.chain().focus().toggleUnderline().run(),
  },
  {
    mark: "strike",
    icon: FiStrikethrough,
    run: (editor) => editor.chain().focus().toggleStrike().run(),
  },
  {
    mark: "bulletList",
    icon: FiList,
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    mark: "orderedList",
    icon: FiListOrdered,
    run: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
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
  error?: string;
  /** Marks the label with the red asterisk. */
  required?: boolean;
  minH?: string;
  "data-cy"?: string;
}

/**
 * Text with a few marks (bold, italic, underline, strike, lists, links typed
 * or pasted), on Tiptap: a toolbar over the text and the usual shortcuts
 * (⌘B, ⌘I, ⌘U). Its schema holds only those marks, so what it reads, what
 * a paste brings and what it sends are always that small subset.
 */
export function RichTextField({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  onBlur,
  error,
  required,
  minH = "28",
  "data-cy": dataCy,
}: RichTextFieldProps) {
  const { t } = useTranslation("common");
  const labelId = useId();
  /** The HTML the editor last sent: an echo of it is not written back. */
  const sent = useRef<string | null>(value);
  const changed = useRef(onChange);
  const left = useRef(onBlur);
  useEffect(() => {
    changed.current = onChange;
    left.current = onBlur;
  }, [onChange, onBlur]);
  const isTooLong = maxLength !== undefined && (value?.length ?? 0) > maxLength;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        link: {
          openOnClick: false,
          autolink: true,
          protocols: ["http", "https", "mailto"],
          HTMLAttributes: {
            target: "_blank",
            rel: "noopener noreferrer nofollow",
          },
        },
      }),
      Placeholder.configure({ placeholder: placeholder ?? "" }),
    ],
    content: value ? sanitizeRichText(value) : "",
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": labelId,
      },
    },
    onUpdate: ({ editor: current }) => {
      const next = richTextValue(current.getHTML());
      sent.current = next;
      changed.current(next);
    },
    onBlur: () => left.current?.(),
  });

  // A value from outside (another deal, a save that came back) is drawn; the
  // one being typed is left alone, so the caret stays where it is.
  useEffect(() => {
    if (!editor || value === sent.current) return;
    sent.current = value;
    editor.commands.setContent(value ? sanitizeRichText(value) : "", {
      emitUpdate: false,
    });
  }, [editor, value]);

  const active = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      new Set<Mark>(
        TOOLS.map(({ mark }) => mark).filter((mark) => current?.isActive(mark)),
      ),
    equalityFn: (a, b) =>
      a.size === b?.size && [...a].every((mark) => b.has(mark)),
  });

  return (
    <Stack gap="1.5" minW={0}>
      <Text
        id={labelId}
        fontSize="sm"
        fontWeight="medium"
        color="text.secondary"
      >
        {label}
        {required ? (
          <Text as="span" color="status.error.fg" ms="1" aria-hidden>
            *
          </Text>
        ) : null}
      </Text>
      <Box
        borderWidth="1px"
        borderColor={isTooLong || error ? "status.error.fg" : "border.default"}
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
          {TOOLS.map(({ mark, icon: Glyph, run }) => {
            const isOn = active?.has(mark) ?? false;
            return (
              <chakra.button
                key={mark}
                type="button"
                aria-label={t(`richText.${mark}`)}
                aria-pressed={isOn}
                title={t(`richText.${mark}`)}
                display="inline-flex"
                alignItems="center"
                justifyContent="center"
                boxSize="7"
                borderRadius="md"
                color={isOn ? "text.brand" : "text.muted"}
                bg={isOn ? "bg.brand.subtle" : undefined}
                _hover={{ bg: "bg.muted", color: "text.primary" }}
                _focusVisible={{
                  outline: "2px solid",
                  outlineColor: "border.focus",
                }}
                disabled={!editor}
                onClick={() => {
                  if (editor) run(editor);
                }}
              >
                <Glyph aria-hidden />
              </chakra.button>
            );
          })}
        </Flex>
        <Box
          css={{
            "& .tiptap": {
              minHeight: minH,
              maxHeight: "72",
              overflowY: "auto",
              paddingInline: "3.5",
              paddingBlock: "2.5",
              fontSize: "sm",
              lineHeight: 1.6,
              color: "text.primary",
              outline: "none",
            },
            "& .tiptap p": { margin: 0 },
            "& .tiptap p + p": { marginTop: "0.5em" },
            "& .tiptap ul, & .tiptap ol": {
              paddingInlineStart: "1.4em",
              margin: "0.25em 0",
            },
            "& .tiptap ul": { listStyleType: "disc" },
            "& .tiptap ol": { listStyleType: "decimal" },
            "& .tiptap a": {
              textDecoration: "underline",
              textUnderlineOffset: "2px",
            },
            "& .tiptap p.is-editor-empty:first-of-type::before": {
              content: "attr(data-placeholder)",
              color: "text.muted",
              float: "left",
              height: 0,
              pointerEvents: "none",
            },
          }}
        >
          <EditorContent editor={editor} />
        </Box>
      </Box>
      {isTooLong || error ? (
        <FieldError>{isTooLong ? t("richText.tooLong") : error}</FieldError>
      ) : null}
    </Stack>
  );
}
