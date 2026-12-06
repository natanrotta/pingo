import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { TagMatch } from "@/modules/contacts/domain/entities/Contact";
import { makeTag } from "@/test/factories";
import { renderWithProviders } from "@/test/render";
import { TagsFilterMenu } from "./TagsFilterMenu";

const VIP = makeTag({ id: "t1", label: "VIP", color: "pink", contactCount: 4 });
const LEADS = makeTag({ id: "t2", label: "Leads", color: "blue" });

const render = (tagIds: string[] = [], tagMatch: TagMatch = "any") => {
  const handlers = {
    onToggle: vi.fn(),
    onMatchChange: vi.fn(),
    onClear: vi.fn(),
  };
  renderWithProviders(
    <TagsFilterMenu
      tags={[VIP, LEADS]}
      tagIds={tagIds}
      tagMatch={tagMatch}
      {...handlers}
    />,
  );
  return handlers;
};

describe("TagsFilterMenu", () => {
  it("opens with its title and a search focused, each tag as a chip", async () => {
    render();
    await userEvent.click(screen.getByRole("button", { name: "Etiquetas" }));
    expect(
      await screen.findByText("Filtrar por etiquetas"),
    ).toBeInTheDocument();
    const search = screen.getByRole("textbox", { name: "Buscar etiqueta" });
    await vi.waitFor(() => expect(search).toHaveFocus());

    const list = screen.getByRole("group", { name: "Etiquetas" });
    expect(within(list).getAllByRole("checkbox")).toHaveLength(2);
    expect(list.querySelectorAll('[data-cy="tag-chip"]')).toHaveLength(2);
    expect(list).toHaveTextContent("4");

    await userEvent.type(search, "lea");
    expect(within(list).getAllByRole("checkbox")).toHaveLength(1);
  });

  it("toggles a tag, changes the match and clears", async () => {
    const { onToggle, onMatchChange, onClear } = render(["t1"]);
    const trigger = screen.getByRole("button", {
      name: "Etiquetas: 1 selecionada",
    });
    expect(trigger).toHaveAttribute("data-active");
    await userEvent.click(trigger);

    const vip = await screen.findByRole("checkbox", { name: "VIP" });
    expect(vip).toBeChecked();
    await userEvent.click(screen.getByRole("checkbox", { name: "Leads" }));
    expect(onToggle).toHaveBeenCalledWith("t2");
    await userEvent.click(screen.getByRole("radio", { name: "Todas" }));
    expect(onMatchChange).toHaveBeenCalledWith("all");
    await userEvent.click(screen.getByRole("button", { name: "Limpar" }));
    expect(onClear).toHaveBeenCalled();
  });
});
