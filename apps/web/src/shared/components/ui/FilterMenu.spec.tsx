import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { FiCircleDot } from "@/shared/components/icons";
import { FilterMenu } from "./FilterMenu";

const OPTIONS = [
  { value: "all", label: "Todos" },
  { value: "on", tone: "success" as const, label: "Conectados" },
  { value: "off", tone: "error" as const, label: "Desconectados" },
];

describe("FilterMenu", () => {
  it("names the filter while nothing is chosen, and offers the choices", async () => {
    const onChange = vi.fn();
    renderWithProviders(
      <FilterMenu
        label="Status"
        icon={FiCircleDot}
        value="all"
        allValue="all"
        options={OPTIONS}
        onChange={onChange}
      />,
    );
    const button = screen.getByRole("button", { name: "Status: Todos" });
    expect(button).toHaveTextContent("Status");
    expect(button).not.toHaveAttribute("data-active");

    await userEvent.click(button);
    const rows = await screen.findAllByRole("menuitemradio");
    expect(
      rows.map((row) =>
        row.querySelector("[data-tone]")?.getAttribute("data-tone"),
      ),
    ).toEqual([undefined, "success", "error"]);
    await userEvent.click(
      screen.getByRole("menuitemradio", { name: "Conectados" }),
    );
    expect(onChange).toHaveBeenCalledWith("on");
  });

  it("shows the choice in force", () => {
    renderWithProviders(
      <FilterMenu
        label="Status"
        icon={FiCircleDot}
        value="off"
        allValue="all"
        options={OPTIONS}
        onChange={vi.fn()}
      />,
    );
    const button = screen.getByRole("button", {
      name: "Status: Desconectados",
    });
    expect(button).toHaveTextContent("Desconectados");
    expect(button).toHaveAttribute("data-active", "true");
  });
});
