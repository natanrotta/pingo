import {
  CatalogEditor,
  type CatalogEditorProps,
} from "@/shared/components/catalog/entry";
import { catalog, firstPage } from "../hooks/useCatalog";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { BUBBLE_SAMPLES } from "@/shared/components/chat/bubbleSamples";

// The language switch saves the choice on the signed-in user.
vi.mock("@/modules/auth/presentation/context/useAuth", () => ({
  useAuth: () => ({ user: null, updateProfile: vi.fn() }),
}));

const { StyleguideGallery, StyleguidePage } = await import("./StyleguidePage");

function section(id: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    `[data-cy="styleguide-${id}"]`,
  );
  if (!element) throw new Error(`No styleguide section "${id}"`);
  return element;
}

describe("StyleguideGallery", () => {
  it("demonstrates a partial failure followed by a windowed table", async () => {
    renderWithProviders(<StyleguideGallery />);
    const table = within(section("components")).getByRole("table", {
      name: "Dispositivos",
    });
    const retry = within(table).getByRole("button", {
      name: "Tentar novamente",
    });
    retry.focus();
    await userEvent.keyboard("{Enter}");
    expect(table).toHaveAttribute("aria-rowcount", "154");
    expect(retry).not.toBeInTheDocument();
  });

  it("renders every section", () => {
    renderWithProviders(<StyleguideGallery />);

    for (const id of [
      "typography",
      "colors",
      "shadows",
      "buttons",
      "badges",
      "fields",
      "cards",
      "states",
      "controls",
      "motion",
      "components",
      "agents",
      "overlays",
      "bubbles",
    ]) {
      expect(section(id)).toBeInTheDocument();
    }
  });

  it("lists the chat tokens with the others", () => {
    renderWithProviders(<StyleguideGallery />);

    expect(within(section("colors")).getByText("chat.out")).toBeInTheDocument();
    expect(
      within(section("colors")).getByText("status.warning.fg"),
    ).toBeInTheDocument();
  });

  it("draws the agents' pieces: avatars, the assignee menu, the banner and the menu's count", () => {
    renderWithProviders(<StyleguideGallery />);
    const agents = within(section("agents"));

    for (const name of [
      "Agente 0",
      "Agente 8",
      "Follow-up",
      "Você",
      "Ninguém",
    ]) {
      expect(agents.getByRole("img", { name })).toBeInTheDocument();
    }
    for (const id of ["compact", "field", "busy"]) {
      expect(
        section("agents").querySelector(
          `[data-cy="styleguide-assignee-${id}"]`,
        ),
      ).not.toBeNull();
    }
    expect(agents.getByText("SDR Bot cuida deste negócio")).toBeInTheDocument();
    expect(agents.getByRole("button", { name: "Assumir agora" })).toBeEnabled();
    expect(
      [...section("agents").querySelectorAll('[data-cy="nav-count"]')].map(
        (node) => node.textContent,
      ),
    ).toEqual(["1", "12", "99+"]);
  });

  it("draws every bubble specimen in both themes", () => {
    renderWithProviders(<StyleguideGallery />);

    for (const appearance of ["light", "dark"]) {
      const wall = document.querySelector<HTMLElement>(
        `[data-cy="bubble-wall-${appearance}"]`,
      );
      expect(wall).not.toBeNull();
      const drawn = [...wall!.querySelectorAll("[data-sample]")].map((node) =>
        node.getAttribute("data-sample"),
      );
      expect(drawn).toEqual(BUBBLE_SAMPLES.map((sample) => sample.id));
    }
    expect(screen.getAllByText("GIF").length).toBeGreaterThan(0);
  });

  it("draws the actions of a message (an Instagram comment's too), the picker and the reply chip in both themes", () => {
    renderWithProviders(<StyleguideGallery />);

    for (const appearance of ["light", "dark"]) {
      const wall = document.querySelector<HTMLElement>(
        `[data-cy="actions-wall-${appearance}"]`,
      );
      expect(wall).not.toBeNull();
      // Theirs, ours, and an Instagram comment's (with its own menu items).
      expect(
        within(wall!).getAllByRole("toolbar", { name: "Ações da mensagem" }),
      ).toHaveLength(3);
      expect(
        within(wall!).getByRole("toolbar", { name: "Reações" }),
      ).toBeInTheDocument();
      expect(
        within(wall!).getAllByRole("button", { name: "Cancelar resposta" }),
      ).toHaveLength(2);
    }
  });
});

describe("StyleguidePage", () => {
  it("resets edits on a new sample and keeps the comparison examples independent", async () => {
    const user = userEvent.setup();
    renderWithProviders(<StyleguidePage />, { initialEntries: [firstPage] });
    const label = () => screen.getByLabelText("children");
    expect(label()).toHaveValue("Salvar");
    await user.clear(label());
    await user.type(label(), "Enviar");
    expect(screen.getByRole("button", { name: "Enviar" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Secundário" }));
    expect(label()).toHaveValue("Exportar");
    await user.click(screen.getByRole("tab", { name: "Comparar" }));
    expect(screen.queryByLabelText("children")).toBeNull();
    expect(screen.queryByText("Enviar")).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Testar Button · props" }),
    );
    expect(label()).toHaveValue("Salvar");
  });
  it("provides editable fields for every example, variation and state", () => {
    function Probe({ fields }: CatalogEditorProps) {
      return <output>{Object.keys(fields).join(",")}</output>;
    }
    const examples = catalog.flatMap((entry) =>
      entry.group === "fundamentos"
        ? []
        : [entry.example, ...entry.variants, ...(entry.states ?? [])].map(
            (item) => ({ key: entry.id + "/" + item.name, item }),
          ),
    );
    expect(new Set(examples.map((e) => e.key)).size).toBe(examples.length);
    const { container } = renderWithProviders(
      <CatalogEditor.Provider value={{ Editor: Probe, outlet: null }}>
        {examples.map(({ key, item }) => (
          <section data-example={key} key={key}>
            {item.render()}
          </section>
        ))}
      </CatalogEditor.Provider>,
    );
    for (const section of container.querySelectorAll("section[data-example]")) {
      expect(
        section.querySelector("output")?.textContent,
        section.getAttribute("data-example") ?? "",
      ).toBeTruthy();
    }
  });
});
