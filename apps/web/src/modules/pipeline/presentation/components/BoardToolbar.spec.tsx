import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AssigneeChoice } from "@/modules/pipeline/presentation/utils/boardFilters";
import { renderWithProviders } from "@/test/render";
import { BoardToolbar } from "./BoardToolbar";

const onAssigneeChange = vi.fn();
const SDR = { id: "a1", name: "SDR Bot", color: 2 };

const render = (
  counts?: { total: number; open: number; won: number; lost: number },
  assignee: AssigneeChoice = "all",
) =>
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
      agents={[SDR]}
      assignee={assignee}
      onAssigneeChange={onAssigneeChange}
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
    expect(
      screen.getByRole("button", { name: /Ordem manual/ }),
    ).toBeInTheDocument();
  });

  it("filters by assignee: the user, nobody or one of the agents", async () => {
    render();
    await userEvent.click(screen.getByRole("button", { name: /^Responsável/ }));
    expect(
      await screen.findByRole("menuitemradio", { name: "Comigo" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitemradio", { name: "Sem responsável" }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("menuitemradio", { name: "SDR Bot" }),
    );
    expect(onAssigneeChange).toHaveBeenCalledWith("a1");
  });

  it("names the assignee filter in force", () => {
    render(undefined, "a1");
    expect(
      screen.getByRole("button", { name: "Responsável: SDR Bot" }),
    ).toHaveAttribute("data-active", "true");
  });
});
