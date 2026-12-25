import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router-dom";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { makeAiNoticeSettings } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

vi.mock("@/modules/account/presentation/pages/ApiPage", () => ({
  ApiPage: () => <button>Novo token</button>,
}));

vi.mock("@/modules/webhooks", () => ({
  AccountWebhooksPanel: () => <button>Novo webhook</button>,
}));

const aiNotices = vi.hoisted(() => ({ get: vi.fn(), preview: vi.fn() }));
const customFields = vi.hoisted(() => ({ listTemplates: vi.fn() }));
const seat = vi.hoisted(() => ({
  active: { role: "ADMIN", features: ["AI_ACTIONS"] },
}));
vi.mock("@/core/di/repositories", () => ({
  repositories: { aiNotices, customFields },
}));

vi.mock("@/modules/auth/presentation/context/useAuth", () => ({
  useAuth: () => ({
    user: {
      id: "u1",
      active: seat.active,
      name: "Ana Teste",
      email: "ana@teste.com",
      emailVerified: true,
      hasPassword: true,
      avatarRef: "user-01",
      language: "pt-BR",
    },
    isSubmitting: false,
    updateProfile: vi.fn(),
    requestPasswordReset: vi.fn(),
  }),
}));

const { SettingsPage } = await import("./SettingsPage");

function Search() {
  return <output data-testid="search">{useLocation().search}</output>;
}

const navItem = (name: RegExp) =>
  within(
    screen.getByRole("navigation", { name: "Seções das configurações" }),
  ).getByRole("button", { name });

describe("SettingsPage", () => {
  it("hides API e MCP and falls back to Perfil without PUBLIC_API", () => {
    renderWithProviders(<SettingsPage />, {
      initialEntries: ["/settings?tab=api"],
    });
    expect(screen.queryByRole("button", { name: /^API e MCP/ })).toBeNull();
    expect(navItem(/^Perfil/)).toHaveAttribute("aria-current", "page");
  });

  it("opens API e MCP from settings when PUBLIC_API is enabled", async () => {
    seat.active.features.push("PUBLIC_API");
    try {
      renderWithProviders(
        <>
          <SettingsPage />
          <Search />
        </>,
        { initialEntries: ["/settings"] },
      );
      await userEvent.click(navItem(/^API e MCP/));
      expect(
        await screen.findByRole("button", { name: "Novo token" }),
      ).toBeVisible();
      expect(screen.getByTestId("search")).toHaveTextContent("?tab=api");
    } finally {
      seat.active.features.pop();
    }
  });

  it("opens Webhooks for an ADMIN with the module, and for nobody else", async () => {
    const at = { initialEntries: ["/settings?tab=webhooks"] };
    const before = seat.active;
    try {
      seat.active = { role: "ADMIN", features: ["DEVICE_WEBHOOKS"] };
      const { unmount } = renderWithProviders(<SettingsPage />, at);
      expect(
        await screen.findByRole("button", { name: "Novo webhook" }),
      ).toBeVisible();
      expect(navItem(/^Webhooks/)).toHaveAttribute("aria-current", "page");
      unmount();

      seat.active = { role: "USER", features: ["DEVICE_WEBHOOKS"] };
      renderWithProviders(<SettingsPage />, at);
      expect(screen.queryByRole("button", { name: /^Webhooks/ })).toBeNull();
      expect(navItem(/^Perfil/)).toHaveAttribute("aria-current", "page");
    } finally {
      seat.active = before;
    }
  });

  it("opens on Perfil, under the Configurações header", () => {
    renderWithProviders(<SettingsPage />, { initialEntries: ["/settings"] });

    expect(
      screen.getByRole("heading", { name: "Configurações" }),
    ).toBeInTheDocument();
    expect(navItem(/^Perfil/)).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { name: "Perfil" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Nome" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Alterar senha" }),
    ).toBeInTheDocument();
  });

  it("opens the section named in the URL and keeps the chosen one there", async () => {
    renderWithProviders(
      <>
        <SettingsPage />
        <Search />
      </>,
      { initialEntries: ["/settings?tab=preferences"] },
    );
    expect(
      screen.getByRole("radiogroup", { name: "Tamanho do texto" }),
    ).toBeInTheDocument();

    await userEvent.click(navItem(/^Perfil/));

    expect(screen.getByTestId("search")).toHaveTextContent("");
    expect(screen.getByRole("textbox", { name: "Nome" })).toBeInTheDocument();
  });

  it("opens Aprovações from its link, after Perfil and Preferências", async () => {
    aiNotices.get.mockResolvedValue(makeAiNoticeSettings());
    aiNotices.preview.mockResolvedValue({ text: "Prévia" });
    renderWithProviders(<SettingsPage />, {
      initialEntries: ["/settings?tab=approvals"],
    });

    const nav = screen.getByRole("navigation", {
      name: "Seções das configurações",
    });
    expect(
      within(nav)
        .getAllByRole("button")
        .map((item) => item.textContent),
    ).toEqual([
      "PerfilNome, avatar e senha",
      "PreferênciasTema, texto e idioma",
      "AprovaçõesWhatsApp e mensagem",
      "EquipePessoas e módulos",
    ]);
    expect(navItem(/^Aprovações/)).toHaveAttribute("aria-current", "page");
    expect(
      await screen.findByRole("heading", { name: "WhatsApp de avisos" }),
    ).toBeInTheDocument();
  });

  it("opens Campos personalizados for who has contacts or deals only", async () => {
    customFields.listTemplates.mockResolvedValue([]);
    const at = { initialEntries: ["/settings?tab=custom-fields"] };
    seat.active = { role: "MEMBER", features: ["PIPELINE"] };
    const { unmount } = renderWithProviders(<SettingsPage />, at);
    expect(navItem(/^Campos personalizados/)).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(await screen.findByText("Nenhum modelo ainda")).toBeInTheDocument();
    unmount();

    seat.active = { role: "ADMIN", features: ["AI_ACTIONS"] };
    renderWithProviders(<SettingsPage />, at);
    expect(navItem(/^Perfil/)).toHaveAttribute("aria-current", "page");
    expect(screen.queryByText(/^Campos personalizados/)).toBeNull();
  });

  it("keeps the settings header and navigation mounted when opening a new model", async () => {
    seat.active.features.push("CONTACTS");
    customFields.listTemplates.mockResolvedValue([]);
    try {
      renderWithProviders(
        <Routes>
          <Route path={ROUTE_PATHS.settings} element={<SettingsPage />} />
          <Route
            path={ROUTE_PATHS.customFieldTemplate}
            element={<SettingsPage />}
          />
        </Routes>,
        { initialEntries: ["/settings?tab=custom-fields"] },
      );
      const header = screen.getByRole("heading", { name: "Configurações" });
      const nav = navItem(/^Campos personalizados/);
      await userEvent.click(
        await screen.findByRole("link", { name: /Novo modelo/ }),
      );
      expect(screen.getByLabelText(/^Nome do modelo/)).toBeVisible();
      expect(screen.getByRole("heading", { name: "Configurações" })).toBe(
        header,
      );
      expect(navItem(/^Campos personalizados/)).toBe(nav);
      expect(nav).toHaveAttribute("aria-current", "page");
      await userEvent.click(
        screen.getByRole("link", { name: "Voltar aos modelos" }),
      );
      expect(await screen.findByText("Nenhum modelo ainda")).toBeVisible();
      expect(navItem(/^Campos personalizados/)).toBe(nav);
    } finally {
      seat.active.features.pop();
    }
  });

  it("opens Perfil for an old link to Segurança, or an unknown section", () => {
    renderWithProviders(<SettingsPage />, {
      initialEntries: ["/settings?tab=security"],
    });

    expect(navItem(/^Perfil/)).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByRole("button", { name: "Alterar senha" }),
    ).toBeInTheDocument();
  });
});
