import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { BoardToolbar } from "./BoardToolbar";

const render = (counts?: { total: number; open: number; won: number; lost: number }) =>
  renderWithProviders(
    <BoardToolbar
      search=""
      onSearchChange={vi.fn()}
      tags={[]}
      tagIds={[]}
      onToggleTag={vi.fn()}
      onClearTags={vi.fn()}
      status="all"
      onStatusChange={vi.fn()}
      sort="manual"
      onSortChange={vi.fn()}
      counts={counts ? { stages: [], ...counts } : undefined}
    />,
  );

describe("BoardToolbar", () => {
  it("sums up the deals in a pill: total, open, won and lost", () => {
    render({ total: 12, open: 9, won: 1, lost: 2 });
    const summary = document.querySelector('[data-cy="pipeline-summary"]');
    expect(summary).toHaveTextContent("12 negócios");
    expect(summary).toHaveTextContent("9 em aberto");
    expect(summary).toHaveTextContent("1 ganho");
    expect(summary).toHaveTextContent("2 perdidos");
  });

  it("shows no pill before the counts arrive, and names the manual order", () => {
    render();
    expect(document.querySelector('[data-cy="pipeline-summary"]')).toBeNull();
    expect(screen.getByRole("button", { name: /Ordem manual/ })).toBeInTheDocument();
  });
});
