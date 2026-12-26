import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { EditorView } from "@codemirror/view";
import { renderWithProviders } from "@/test/render";
import { CodeView, type CodeViewHandle } from "./CodeView";

const editorOf = () => {
  const content = document.querySelector<HTMLElement>('[data-cy="code-view"]');
  if (!content) throw new Error("no editor");
  const view = EditorView.findFromDOM(content);
  if (!view) throw new Error("no view");
  return { content, view };
};

describe("CodeView", () => {
  it("shows the code with its accessible name and passes on what changes", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <CodeView
        value={"<p>\n  oi\n</p>"}
        onChange={onChange}
        ariaLabel="HTML"
        isInvalid
        describedBy="note"
      />,
    );
    const { content, view } = editorOf();
    expect(content).toHaveAttribute("aria-label", "HTML");
    expect(content).toHaveAttribute("aria-invalid", "true");
    expect(content).toHaveAttribute("aria-describedby", "note");
    expect(view.state.doc.lines).toBe(3);

    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: "<b>" } });
    expect(onChange).toHaveBeenCalledWith("<b>");
  });

  it("inserts a text in place of the selection", () => {
    const onChange = vi.fn();
    const ref = createRef<CodeViewHandle>();
    renderWithProviders(
      <CodeView ref={ref} value="<p>oi</p>" onChange={onChange} ariaLabel="HTML" />,
    );
    editorOf().view.dispatch({ selection: { anchor: 3, head: 5 } });
    ref.current?.insert("{{x}}");
    expect(onChange).toHaveBeenLastCalledWith("<p>{{x}}</p>");
    ref.current?.insert("!");
    expect(onChange).toHaveBeenLastCalledWith("<p>{{x}}!</p>");
  });

  it("inserts at the end of the page while nobody placed the cursor", () => {
    const onChange = vi.fn();
    const ref = createRef<CodeViewHandle>();
    renderWithProviders(
      <CodeView
        ref={ref}
        value="<!DOCTYPE html><body>oi</body>"
        onChange={onChange}
        ariaLabel="HTML"
      />,
    );
    ref.current?.insert("{{x}}");
    expect(onChange).toHaveBeenLastCalledWith("<!DOCTYPE html><body>oi{{x}}</body>");
    ref.current?.insert("!");
    expect(onChange).toHaveBeenLastCalledWith("<!DOCTYPE html><body>oi{{x}}!</body>");
  });

  it("takes a value set from outside", () => {
    const { rerender } = renderWithProviders(
      <CodeView value="<p>a</p>" onChange={vi.fn()} ariaLabel="HTML" />,
    );
    rerender(<CodeView value="<p>b</p>" onChange={vi.fn()} ariaLabel="HTML" />);
    expect(editorOf().view.state.doc.toString()).toBe("<p>b</p>");
  });
});
