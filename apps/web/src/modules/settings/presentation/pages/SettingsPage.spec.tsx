import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { makeAiNoticeSettings } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const aiNotices = vi.hoisted(() => ({ get: vi.fn(), preview: vi.fn() }));
vi.mock("@/core/di/repositories", () => ({ repositories: { aiNotices } }));

vi.mock("@/modules/auth/presentation/context/useAuth", () => ({
  useAuth: () => ({
    user: {
      id: "u1",
      name: "Ana Teste",
      email: "ana@teste.com",
      emailVerified: true,
      hasPassword: true,
      avatarUrl: "",
      language: "pt-BR",
    },
    isSubmitting: false,
    updateProfile: vi.fn(),
    uploadAvatar: vi.fn(),
    removeAvatar: vi.fn(),
    requestPasswordReset: vi.fn(),
  }),
}));

const { SettingsPage } = await import("./SettingsPage");

function Search() {
  return <output data-testid="search">{useLocation().search}</output>;
}

describe("SettingsPage", () => {
  it("opens on Perfil, under the Configurações header", () => {
    renderWithProviders(<SettingsPage />, { initialEntries: ["/settings"] });

    expect(
      screen.getByRole("heading", { name: "Configurações" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Perfil" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      screen.getByRole("textbox", { name: "Nome completo" }),
    ).toBeInTheDocument();
  });

  it("opens the tab named in the URL and keeps the chosen one there", async () => {
    renderWithProviders(
      <>
        <SettingsPage />
        <Search />
      </>,
      { initialEntries: ["/settings?tab=security"] },
    );
    expect(
      screen.getByRole("button", { name: "Alterar senha" }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "Preferências" }));

    expect(screen.getByTestId("search")).toHaveTextContent("?tab=preferences");
    expect(
      screen.getByRole("radiogroup", { name: "Tamanho do texto" }),
    ).toBeInTheDocument();
  });

  it("opens Aprovações from its link, between Preferências and Segurança", async () => {
    aiNotices.get.mockResolvedValue(makeAiNoticeSettings());
    aiNotices.preview.mockResolvedValue({ text: "Prévia" });
    renderWithProviders(<SettingsPage />, {
      initialEntries: ["/settings?tab=approvals"],
    });

    expect(
      screen.getAllByRole("tab").map((tab) => tab.textContent),
    ).toEqual(["Perfil", "Preferências", "Aprovações", "Segurança"]);
    expect(screen.getByRole("tab", { name: "Aprovações" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      await screen.findByRole("heading", { name: "WhatsApp de avisos" }),
    ).toBeInTheDocument();
  });

  it("falls back to Perfil for an unknown tab", () => {
    renderWithProviders(<SettingsPage />, {
      initialEntries: ["/settings?tab=nope"],
    });

    expect(screen.getByRole("tab", { name: "Perfil" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});
