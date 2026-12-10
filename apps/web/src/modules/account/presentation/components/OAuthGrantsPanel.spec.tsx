import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { OAuthGrantDTO } from "@pingo/shared-types";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  account: { listOAuthGrants: vi.fn(), revokeOAuthGrant: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { OAuthGrantsPanel } = await import("./OAuthGrantsPanel");
const { account } = repositories;

const grant = (overrides: Partial<OAuthGrantDTO> = {}): OAuthGrantDTO => ({
  id: "g1",
  client: { name: "Assistente", kind: "registered", uri: null },
  agent: { id: "a1", name: "SDR Bot", color: 0, active: true, deleted: false },
  createdAt: "2026-12-01T10:00:00.000Z",
  lastUsedAt: "2026-12-02T16:41:00.000Z",
  ...overrides,
});

const rowOf = (name: string) =>
  screen
    .getAllByRole("row")
    .find(
      (row) =>
        row.getAttribute("data-cy") === "data-table-row" &&
        row.textContent?.includes(name),
    ) as HTMLElement;

describe("OAuthGrantsPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    account.listOAuthGrants.mockResolvedValue([
      grant(),
      grant({
        id: "g2",
        client: {
          name: "Planilha",
          kind: "metadata_document",
          uri: "https://planilha.example",
        },
        agent: {
          id: "a2",
          name: "Recepção",
          color: 1,
          active: false,
          deleted: false,
        },
        lastUsedAt: null,
      }),
      grant({
        id: "g3",
        client: { name: "Antigo", kind: "registered", uri: null },
        agent: {
          id: "a3",
          name: "Removido",
          color: 2,
          active: false,
          deleted: true,
        },
      }),
    ]);
    account.revokeOAuthGrant.mockResolvedValue(undefined);
  });

  it("lists each application with its agent, when it was made and last used", async () => {
    renderWithProviders(<OAuthGrantsPanel />);
    await screen.findByRole("table", { name: "Aplicativos conectados" });

    const used = rowOf("Assistente");
    expect(used).toHaveTextContent("SDR Bot");
    expect(used).toHaveTextContent("Em uso");
    expect(used).toHaveTextContent(/Criado .+ · Usado .+/);
    // The name is the application's own word.
    expect(used).toHaveTextContent("Nome informado pelo aplicativo");

    const unused = rowOf("Planilha");
    expect(unused).toHaveTextContent("Sem uso");
    expect(unused).not.toHaveTextContent("Usado");
  });

  it("says when an authorization no longer works because of its agent", async () => {
    renderWithProviders(<OAuthGrantsPanel />);
    await screen.findByRole("table", { name: "Aplicativos conectados" });
    expect(rowOf("Planilha")).toHaveTextContent("Agente desligado");
    expect(rowOf("Antigo")).toHaveTextContent("Agente excluído");
    expect(rowOf("Assistente")).not.toHaveTextContent(/desligado|excluído/);
  });

  it("revokes one after asking, and reads the list again", async () => {
    renderWithProviders(<OAuthGrantsPanel />);
    await screen.findByRole("table", { name: "Aplicativos conectados" });

    await userEvent.click(
      within(rowOf("Assistente")).getByRole("button", {
        name: "Revogar Assistente",
      }),
    );
    expect(account.revokeOAuthGrant).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Assistente perde o acesso na hora");

    account.listOAuthGrants.mockResolvedValue([]);
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Revogar" }),
    );

    await waitFor(() =>
      expect(account.revokeOAuthGrant).toHaveBeenCalledWith("g1"),
    );
    expect(
      await screen.findByText("Nenhum aplicativo conectado"),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
  });

  it("says when nobody is connected", async () => {
    account.listOAuthGrants.mockResolvedValue([]);
    renderWithProviders(<OAuthGrantsPanel />);
    expect(
      await screen.findByText("Nenhum aplicativo conectado"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("says when the list could not be read", async () => {
    account.listOAuthGrants.mockRejectedValue(new Error("down"));
    renderWithProviders(<OAuthGrantsPanel />);
    expect(
      await screen.findByText("Não foi possível carregar os aplicativos"),
    ).toBeInTheDocument();
  });
});
