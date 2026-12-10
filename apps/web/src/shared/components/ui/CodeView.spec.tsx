import { describe, expect, it, vi } from "vitest";
import { EditorView } from "@codemirror/view";
import { renderWithProviders } from "@/test/render";
import { CodeView } from "./CodeView";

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

    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: "<b>" },
    });
    expect(onChange).toHaveBeenCalledWith("<b>");
  });

  it("takes a value set from outside", () => {
    const { rerender } = renderWithProviders(
      <CodeView value="<p>a</p>" onChange={vi.fn()} ariaLabel="HTML" />,
    );
    rerender(<CodeView value="<p>b</p>" onChange={vi.fn()} ariaLabel="HTML" />);
    expect(editorOf().view.state.doc.toString()).toBe("<p>b</p>");
  });
});
