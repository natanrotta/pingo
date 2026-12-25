import { memo, useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { Box } from "@chakra-ui/react";
import { basicSetup } from "codemirror";
import { html } from "@codemirror/lang-html";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";

export interface CodeViewHandle {
  /** Puts the text where the cursor is, in place of what is selected. While
   *  nobody placed it, at the end of the page (inside `</body>`): the start is
   *  before the doctype. */
  insert: (text: string) => void;
}

interface CodeViewProps {
  ref?: Ref<CodeViewHandle>;
  value: string;
  onChange: (value: string) => void;
  /** The accessible name of the editor ("HTML"). */
  ariaLabel: string;
  /** Says the content is wrong: the edge turns red. */
  isInvalid?: boolean;
  /** The id of the line that says why (`aria-describedby`). */
  describedBy?: string;
  dataCy?: string;
  minH?: string;
}

const color = (token: string) => `var(--chakra-colors-${token})`;
/** The theme's code font and the "xs" step of the type scale. */
const MONO = "var(--chakra-fonts-mono)";
const TEXT_XS = "var(--chakra-font-sizes-xs)";

/** The colors of the code, from the theme's tokens: right in light and dark. */
const highlight = HighlightStyle.define([
  { tag: [tags.tagName, tags.angleBracket], color: color("blue-fg") },
  { tag: tags.attributeName, color: color("purple-fg") },
  { tag: [tags.attributeValue, tags.string], color: color("green-fg") },
  { tag: [tags.comment, tags.meta, tags.documentMeta], color: color("text-muted"), fontStyle: "italic" },
  { tag: [tags.propertyName, tags.keyword], color: color("orange-fg") },
  { tag: [tags.number, tags.unit, tags.color], color: color("teal-fg") },
]);

const theme = EditorView.theme({
  "&": {
    height: "100%",
    fontSize: TEXT_XS,
    color: color("text-primary"),
    backgroundColor: "transparent",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    fontFamily: MONO,
    lineHeight: "20px",
  },
  ".cm-content": { caretColor: color("text-primary"), paddingBlock: "10px" },
  ".cm-cursor": { borderLeftColor: color("text-primary") },
  ".cm-gutters": {
    backgroundColor: "transparent",
    color: color("text-muted"),
    borderRight: `1px solid ${color("border-subtle")}`,
  },
  ".cm-lineNumbers .cm-gutterElement": { paddingInline: "12px 8px" },
  ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: color("bg-muted") },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
    { backgroundColor: color("blue-muted") },
  ".cm-matchingBracket": { backgroundColor: color("bg-emphasized"), outline: "none" },
  ".cm-foldPlaceholder": {
    backgroundColor: color("bg-muted"),
    border: "none",
    color: color("text-muted"),
  },
  ".cm-tooltip": {
    backgroundColor: color("bg-surface"),
    border: `1px solid ${color("border-subtle")}`,
    borderRadius: "8px",
  },
  ".cm-panels": { backgroundColor: color("bg-surface"), color: color("text-primary") },
});

/**
 * An HTML code editor: line numbers, colors, folding, bracket matching,
 * search (Ctrl/⌘+F) and tag completion. Long lines wrap, so nothing hides
 * past the right edge. Changes made from outside (a file loaded, the code
 * formatted) replace the content and keep the undo history.
 */
export const CodeView = memo(function CodeView({
  ref,
  value,
  onChange,
  ariaLabel,
  isInvalid = false,
  describedBy,
  dataCy = "code-view",
  minH = "320px",
}: CodeViewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const attributes = useRef(new Compartment());
  const initial = useRef(value);
  const isPlaced = useRef(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: initial.current,
        extensions: [
          basicSetup,
          html(),
          syntaxHighlighting(highlight),
          theme,
          EditorView.lineWrapping,
          attributes.current.of([]),
          EditorView.updateListener.of((update) => {
            if (update.selectionSet || (update.focusChanged && update.view.hasFocus)) {
              isPlaced.current = true;
            }
            if (update.docChanged) onChangeRef.current(update.state.doc.toString());
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      insert: (text) => {
        const view = viewRef.current;
        if (!view) return;
        if (!isPlaced.current) {
          const code = view.state.doc.toString();
          const end = code.toLowerCase().lastIndexOf("</body");
          view.dispatch({ selection: { anchor: end < 0 ? code.length : end } });
        }
        view.dispatch(view.state.replaceSelection(text));
        view.focus();
      },
    }),
    [],
  );

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: attributes.current.reconfigure(
        EditorView.contentAttributes.of({
          "aria-label": ariaLabel,
          "aria-multiline": "true",
          ...(isInvalid ? { "aria-invalid": "true" } : {}),
          ...(describedBy ? { "aria-describedby": describedBy } : {}),
          "data-cy": dataCy,
        }),
      ),
    });
  }, [ariaLabel, isInvalid, describedBy, dataCy]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (value !== current) {
      view.dispatch({ changes: { from: 0, to: current.length, insert: value } });
      // The cursor was of the code that left.
      isPlaced.current = false;
    }
  }, [value]);

  return (
    <Box
      ref={hostRef}
      h="full"
      minH={minH}
      overflow="hidden"
      bg="bg.sunken"
      borderWidth="1px"
      borderColor={isInvalid ? "status.error.border" : "border.subtle"}
      borderRadius="lg"
      _focusWithin={{ borderColor: isInvalid ? "status.error.border" : "border.focus" }}
      css={{ "& .cm-editor": { height: "100%" } }}
      data-cy={`${dataCy}-frame`}
    />
  );
});
