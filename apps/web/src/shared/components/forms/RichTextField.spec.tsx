import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { RichTextField } from "./RichTextField";

describe("RichTextField", () => {
  it("shows the marks it keeps and drops anything else", async () => {
    renderWithProviders(
      <RichTextField
        label="Descrição"
        value={
          "<p><strong>Oi</strong><script>alert(1)</script></p><ul><li>um</li></ul><h1>t</h1>"
        }
        onChange={vi.fn()}
      />,
    );
    const box = await screen.findByRole("textbox", { name: "Descrição" });
    await waitFor(() =>
      expect(box.querySelector("strong")).toHaveTextContent("Oi"),
    );
    expect(box.querySelector("li")).toHaveTextContent("um");
    expect(box.querySelector("script")).toBeNull();
    expect(box.querySelector("h1")).toBeNull();
  });

  it("sends clean HTML as it changes, and null once empty", async () => {
    const onChange = vi.fn();
    renderWithProviders(
      <RichTextField label="Descrição" value={null} onChange={onChange} />,
    );
    await userEvent.click(
      await screen.findByRole("textbox", { name: "Descrição" }),
    );
    await userEvent.paste("Olá");
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith("<p>Olá</p>"),
    );
    await userEvent.keyboard("{Control>}a{/Control}{Backspace}");
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(null));
  });

  it("offers the marks in a toolbar, the one on pressed", async () => {
    renderWithProviders(
      <RichTextField
        label="Descrição"
        value="<p><strong>x</strong></p>"
        onChange={vi.fn()}
      />,
    );
    await userEvent.click(
      await screen.findByRole("textbox", { name: "Descrição" }),
    );
    const toolbar = screen.getByRole("toolbar", { name: "Formatação" });
    for (const name of [
      "Negrito",
      "Itálico",
      "Sublinhado",
      "Tachado",
      "Lista",
      "Lista numerada",
    ]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    expect(toolbar).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Itálico" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Itálico" })).toHaveAttribute(
        "aria-pressed",
        "true",
      ),
    );
  });
});
