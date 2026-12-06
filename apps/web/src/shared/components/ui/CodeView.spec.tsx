import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { CodeView } from "./CodeView";

describe("CodeView", () => {
  it("numbers each line and passes on what is typed", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <CodeView value={"<p>\n  oi\n</p>"} onChange={onChange} ariaLabel="HTML" />,
    );
    expect(document.querySelector('[data-cy="code-view-gutter"]')?.textContent).toBe(
      "1\n2\n3",
    );
    fireEvent.change(screen.getByLabelText("HTML"), { target: { value: "<b>" } });
    expect(onChange).toHaveBeenCalledWith("<b>");
  });
});
