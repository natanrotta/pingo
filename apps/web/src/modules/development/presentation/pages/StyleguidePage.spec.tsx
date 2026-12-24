import { fireEvent, screen, within } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "@/test/render";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import {
  CatalogEditor,
  type CatalogEditorProps,
} from "@/shared/components/catalog";
import { FOUNDATIONS } from "../../domain/entities/StyleguideNav";
import {
  componentCount,
  filterCatalog,
  findCatalogEntry,
  pages,
} from "../hooks/useCatalog";
import { StyleguidePage } from "./StyleguidePage";

function renderGuide(path = "") {
  return renderWithProviders(
    <Routes>
      <Route
        path={ROUTE_PATHS.styleguide + "/:group?/:item?"}
        element={<StyleguidePage />}
      />
    </Routes>,
    { initialEntries: [ROUTE_PATHS.styleguide + path] },
  );
}

describe("StyleguidePage", () => {
  it("documents every shared field, UI component and skeleton except error boundaries", () => {
    const files = import.meta.glob([
      "/src/shared/components/{forms,ui,skeletons}/*.tsx",
      "!**/*.spec.tsx",
      "!**/*.catalog.tsx",
      "!**/*ErrorBoundary.tsx",
    ]);
    const names = new Set(
      pages.flatMap(
        (page) => findCatalogEntry(page.to.split("/").pop())?.components ?? [],
      ),
    );
    expect(Object.keys(files).length).toBeGreaterThan(0);
    expect(
      Object.keys(files).filter(
        (file) => !names.has(file.split("/").pop()!.replace(".tsx", "")),
      ),
    ).toEqual([]);
  });
  it("edits a nested option without changing the next one", async () => {
    renderGuide("/forms/select-field");
    fireEvent.change(await screen.findByLabelText("options[0].label"), {
      target: { value: "Documento" },
    });
    expect(screen.getByRole("option", { name: "Documento" })).toHaveValue(
      "text",
    );
    expect(screen.getByLabelText("options[1].label")).toHaveValue("Imagem");
  });
  it("keeps the form and its editor in sync", async () => {
    renderGuide("/forms/form-field");
    const input = await screen.findByLabelText("Nome");
    fireEvent.change(input, { target: { value: "Vendas" } });
    const prop = screen.getByLabelText("value");
    expect(prop).toHaveValue("Vendas");
    fireEvent.change(prop, { target: { value: "Suporte" } });
    expect(input).toHaveValue("Suporte");
  });
  it("isolates edits from the comparison and restores the default on invalid routes", async () => {
    renderGuide("/unknown/button");
    fireEvent.change(await screen.findByLabelText("children"), {
      target: { value: "Editar" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "Comparar" }));
    expect(
      (await screen.findAllByRole("button", { name: "Salvar" }))[0],
    ).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
    expect(screen.queryByLabelText("children")).toBeNull();
  });
  it("exposes an editor in every example, variant and state", async () => {
    function Probe({ fields }: CatalogEditorProps) {
      return Object.keys(fields).length > 0 ? (
        <output data-testid="controls" />
      ) : null;
    }
    const samples = pages.slice(FOUNDATIONS.length).flatMap(({ to }) => {
      const entry = findCatalogEntry(to.split("/").pop());
      if (!entry) throw new Error(to);
      return [entry.example, ...entry.variants, ...(entry.states ?? [])].map(
        (sample) => ({
          to,
          sample,
        }),
      );
    });
    const { container } = renderWithProviders(
      <CatalogEditor.Provider value={{ Editor: Probe, outlet: null }}>
        {samples.map(({ to, sample }, index) => (
          <section key={index} data-sample={to + " " + sample.name}>
            {sample.render()}
          </section>
        ))}
      </CatalogEditor.Provider>,
    );
    await screen.findAllByTestId("controls");
    const sections = Array.from(container.querySelectorAll("[data-sample]"));
    expect(sections).toHaveLength(samples.length);
    expect(
      sections
        .filter((section) => !section.querySelector('[data-testid="controls"]'))
        .map((section) => section.getAttribute("data-sample")),
    ).toEqual([]);
  });
  it("bounds numeric scenario controls and restores the sample on reset", async () => {
    renderGuide("/feedback/entity-card-skeleton");
    const count = await screen.findByLabelText("count");
    fireEvent.change(count, { target: { value: "100000" } });
    fireEvent.blur(count);
    expect(count).toHaveValue(12);
    fireEvent.click(screen.getByRole("button", { name: "Reiniciar exemplo" }));
    expect(await screen.findByLabelText("count")).toHaveValue(1);
  });
  it("indexes each page once and loads the matching source for every component", async () => {
    expect(new Set(pages.map((page) => page.to)).size).toBe(
      componentCount + FOUNDATIONS.length,
    );
    for (const page of pages.slice(FOUNDATIONS.length)) {
      const entry = findCatalogEntry(page.to.split("/").pop());
      if (!entry) throw new Error(`Missing catalog entry for ${page.to}`);
      expect(page.to).toBe(
        `${ROUTE_PATHS.styleguide}/${entry.group}/${entry.id}`,
      );
      expect(entry.example.render).toBeTypeOf("function");
      expect(await entry.loadSource()).toContain(`id: "${entry.id}"`);
    }
    expect(filterCatalog("ESPACAMENTO")[0].items[0].name).toBe(
      "Espaçamento e raios",
    );
    expect(filterCatalog("formularios FilterBar")[0].items[0].name).toBe(
      "Busca",
    );
    expect(filterCatalog("xpto-nada")).toHaveLength(0);
  });
  it("navigates to a foundation from the keyboard search without accents", async () => {
    renderGuide("/forms/filter-bar");
    fireEvent.keyDown(window, { key: "/" });
    const input = await screen.findByPlaceholderText("Buscar na biblioteca");
    fireEvent.change(input, { target: { value: "espacamento" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(
      await screen.findByRole("heading", { name: "Espaçamento e raios" }),
    ).toBeInTheDocument();
  });
  it("finds semantic colors outside the current family", () => {
    renderGuide("/foundations/colors");
    expect(screen.queryByText("chat.out")).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("Filtrar tokens"), {
      target: { value: "chat.out" },
    });
    expect(screen.getByText("chat.out")).toBeInTheDocument();
  });
  it("applies label and status changes to the badge", async () => {
    renderGuide("/feedback/status-badge");
    fireEvent.click(
      await screen.findByRole("button", { name: "StatusBadge · props" }),
    );
    fireEvent.change(screen.getByLabelText("label"), {
      target: { value: "Recusado" },
    });
    const error = screen.getByRole("button", { name: "error" });
    fireEvent.click(error);
    expect(screen.getByText("Recusado")).toBeInTheDocument();
    expect(error).toHaveAttribute("aria-pressed", "true");
  });
  it("renders validation feedback typed into the field controls", async () => {
    renderGuide("/forms/form-field");
    fireEvent.click(
      await screen.findByRole("button", { name: "FormField · props" }),
    );
    fireEvent.change(await screen.findByLabelText("error"), {
      target: { value: "Campo inválido" },
    });
    expect(await screen.findByText("Campo inválido")).toBeInTheDocument();
  });
  it("edits and resets the live sample, then switches to a different state", async () => {
    renderGuide();
    const input = await screen.findByLabelText("children");
    fireEvent.change(input, { target: { value: "Teste" } });
    expect(screen.getByRole("button", { name: "Teste" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "disabled" }));
    expect(screen.getByRole("button", { name: "Teste" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Reiniciar exemplo" }));
    expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Secundário" }));
    expect(screen.getByRole("button", { name: "Exportar" })).toBeEnabled();
    expect(screen.getByLabelText("children")).toHaveValue("Exportar");
    expect(screen.getByRole("button", { name: "outline" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
  it("shares the loading control with Save and Cancel without locking the example", async () => {
    renderGuide();
    fireEvent.click(
      await screen.findByRole("button", { name: "Salvar com carregamento" }),
    );
    const [loading, other] = screen.getAllByRole("button", { name: "loading" });
    fireEvent.click(loading);
    expect(loading).toHaveAttribute("aria-pressed", "true");
    expect(other).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(loading).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(loading).toHaveAttribute("aria-pressed", "true");
  });
  it("loads the actual example file only on the code tab", async () => {
    renderGuide("/forms/filter-bar/");
    expect(screen.queryByText(/defineCatalogEntry/)).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Código" }));
    expect(
      await screen.findByText(/const filterBarCatalog/),
    ).toBeInTheDocument();
  });
  it("opens a variant from the gallery and resets the sample when navigating", async () => {
    renderGuide("/actions/button");
    fireEvent.click(screen.getByRole("tab", { name: "Comparar" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Testar Primário" }),
    );
    const main = within(screen.getByRole("main"));
    expect(
      await main.findByRole("button", { name: "Criar campanha" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: /Próximo ·/ }));
    expect(
      await main.findByRole("tabpanel", { name: "Testar" }),
    ).toBeInTheDocument();
    expect(main.queryByRole("button", { name: "Criar campanha" })).toBeNull();
  });
});
