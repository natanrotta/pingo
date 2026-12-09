import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ApiTokenDTO } from "@pingo/shared-types";
import { makeAgent } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  account: {
    listApiTokens: vi.fn(),
    createApiToken: vi.fn(),
    revokeApiToken: vi.fn(),
    checkHealth: vi.fn(),
    listOAuthGrants: vi.fn(),
    revokeOAuthGrant: vi.fn(),
  },
  agents: { list: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const download = vi.hoisted(() => ({ downloadJson: vi.fn() }));
vi.mock("@/shared/utils/download", () => download);

const { ApiPage } = await import("./ApiPage");

const { account, agents } = repositories;
const ORIGIN = window.location.origin;
const MCP_URL = `${ORIGIN}/api/mcp`;
const REST_URL = `${ORIGIN}/api/v1`;
const SECRET = "pgo_0123456789abcdef0123456789abcdef01234567";
/** No other tool's name on the screen (D7): only the API and the MCP. */
const DENY = /n8n|openbot|zapier|make\.com|\bmake\b|claude|executor/i;
/** The same in every text the web can show. "make" is an English verb there,
 *  so only the capitalized name counts; Postman is the collection's format. */
const LOCALE_DENY = [
  /n8n|openbot|zapier|make\.com|claude|executor/i,
  /\bMake\b/,
];
const LOCALES = import.meta.glob<Record<string, unknown>>(
  "../../../../shared/i18n/locales/*/*.json",
  { eager: true, import: "default" },
);
/** What Conectar shows of the token until it is revealed. */
const MASKED = `Bearer pgo_0123${"•".repeat(12)}`;

const token = (overrides: Partial<ApiTokenDTO> = {}): ApiTokenDTO => ({
  id: "t1",
  name: "Agente",
  agentAccess: "all",
  agentIds: [],
  prefix: "pgo_abcd…wxyz",
  createdAt: "2026-12-01T10:00:00.000Z",
  lastUsedAt: "2026-12-01T16:41:00.000Z",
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

beforeEach(() => {
  vi.resetAllMocks();
  agents.list.mockResolvedValue([
    makeAgent({ id: "a1", key: "sdr-bot", name: "SDR Bot" }),
    makeAgent({ id: "a2", key: "recepcao", name: "Recepção", color: 1 }),
  ]);
  account.checkHealth.mockResolvedValue(undefined);
  account.listOAuthGrants.mockResolvedValue([]);
  account.listApiTokens.mockResolvedValue([
    token(),
    token({
      id: "t2",
      name: "Leitor",
      agentAccess: "selected",
      agentIds: ["a2"],
      lastUsedAt: null,
    }),
  ]);
});

describe("ApiPage", () => {
  it("shows that the API answers, its latency and the MCP URL", async () => {
    renderWithProviders(<ApiPage />);
    const card = await screen.findByRole("region", { name: "Estado da API" });
    await within(card).findByText("Operacional");
    expect(within(card).getByText(/^Latência \d+ ms$/)).toBeInTheDocument();
    expect(within(card).getByText(MCP_URL)).toBeInTheDocument();
    expect(
      within(card).getByRole("button", { name: "Copiar URL do MCP" }),
    ).toBeInTheDocument();
  });

  it("says so when the API does not answer", async () => {
    account.checkHealth.mockRejectedValue(new Error("down"));
    renderWithProviders(<ApiPage />);
    const card = await screen.findByRole("region", { name: "Estado da API" });
    expect(await within(card).findByText("Sem resposta")).toBeInTheDocument();
    expect(within(card).queryByText(/Latência/)).not.toBeInTheDocument();
  });

  it("lists each token with the agents it connects as and its use", async () => {
    renderWithProviders(<ApiPage />);
    await screen.findByRole("table", { name: "Tokens de acesso" });
    await waitFor(() => expect(rowOf("Leitor")).toHaveTextContent("Recepção"));
    const all = rowOf("Agente");
    expect(all).toHaveTextContent("pgo_abcd…wxyz");
    expect(all).toHaveTextContent("Todos os agentes");
    expect(all).toHaveTextContent("Em uso");
    expect(rowOf("Leitor")).toHaveTextContent("Sem uso");
  });

  it("lists the applications connected by OAuth next to the tokens", async () => {
    account.listOAuthGrants.mockResolvedValue([
      {
        id: "g1",
        client: { name: "Assistente", kind: "registered", uri: null },
        agent: {
          id: "a1",
          name: "SDR Bot",
          color: 0,
          active: true,
          deleted: false,
        },
        createdAt: "2026-12-01T10:00:00.000Z",
        lastUsedAt: null,
      },
    ]);
    renderWithProviders(<ApiPage />);
    const table = await screen.findByRole("table", {
      name: "Aplicativos conectados",
    });
    expect(table).toHaveTextContent("Assistente");
    expect(table).toHaveTextContent("SDR Bot");
  });

  it("says so when the agents of a token were all deleted", async () => {
    account.listApiTokens.mockResolvedValue([
      token({ agentAccess: "selected", agentIds: ["gone"] }),
    ]);
    renderWithProviders(<ApiPage />);
    await screen.findByRole("table", { name: "Tokens de acesso" });
    expect(rowOf("Agente")).toHaveTextContent("Agentes excluídos");
  });

  it("creates a token for the chosen agents, shows its value once, and fills Conectar", async () => {
    account.listApiTokens.mockResolvedValue([]);
    account.createApiToken.mockResolvedValue({
      token: SECRET,
      apiToken: token({ id: "t9", name: "Integração" }),
    });
    renderWithProviders(<ApiPage />);

    await userEvent.click(
      await screen.findByRole("button", { name: "Criar token" }),
    );
    const form = await screen.findByRole("dialog", { name: "Novo token" });
    const submit = within(form).getByRole("button", { name: "Criar token" });
    expect(submit).toBeDisabled();
    await userEvent.type(within(form).getByLabelText("Nome"), "Integração");
    expect(
      within(form).getByRole("radio", { name: "Todos os agentes" }),
    ).toBeChecked();
    expect(submit).toBeEnabled();
    await userEvent.click(
      within(form).getByRole("radio", { name: "Só os escolhidos" }),
    );
    // Choosing agents with none chosen makes nothing.
    expect(submit).toBeDisabled();
    await userEvent.click(
      await within(form).findByRole("checkbox", { name: /Recepção/ }),
    );
    await userEvent.click(submit);

    expect(account.createApiToken).toHaveBeenCalledWith({
      name: "Integração",
      agentAccess: "selected",
      agentIds: ["a2"],
    });
    const created = await screen.findByRole("dialog", {
      name: "Token criado",
    });
    expect(within(created).getByText(SECRET)).toBeInTheDocument();
    await userEvent.click(
      within(created).getByRole("button", { name: "Concluir" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    // Gone from the modal for good; only Conectar uses it while the screen is
    // open.
    const connect = screen.getByRole("complementary");
    expect(
      within(connect).getByText("Os valores já vêm com o seu token."),
    ).toBeInTheDocument();
    // Hidden until asked for; the copy still takes the real value.
    expect(within(connect).getByText(MASKED)).toBeInTheDocument();
    expect(
      within(connect).queryByText(`Bearer ${SECRET}`),
    ).not.toBeInTheDocument();
    const reveal = within(connect).getByRole("button", {
      name: "Mostrar token",
    });
    expect(reveal).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(reveal);
    expect(within(connect).getByText(`Bearer ${SECRET}`)).toBeInTheDocument();
    await userEvent.click(
      within(connect).getByRole("button", { name: "Ocultar token" }),
    );
    expect(within(connect).getByText(MASKED)).toBeInTheDocument();
  });

  it("makes a token of every agent even before the agents are known", async () => {
    agents.list.mockRejectedValue(new Error("down"));
    account.createApiToken.mockResolvedValue({
      token: SECRET,
      apiToken: token(),
    });
    renderWithProviders(<ApiPage />);
    await screen.findByRole("table", { name: "Tokens de acesso" });
    await userEvent.click(screen.getByRole("button", { name: "Novo token" }));
    const form = await screen.findByRole("dialog", { name: "Novo token" });
    await userEvent.type(within(form).getByLabelText("Nome"), "Agente");
    await userEvent.click(
      within(form).getByRole("button", { name: "Criar token" }),
    );
    expect(account.createApiToken).toHaveBeenCalledWith({
      name: "Agente",
      agentAccess: "all",
    });
  });

  it("revokes a token after asking, and stops showing its value", async () => {
    account.createApiToken.mockResolvedValue({
      token: SECRET,
      apiToken: token(),
    });
    account.revokeApiToken.mockResolvedValue(undefined);
    renderWithProviders(<ApiPage />);
    await screen.findByRole("table", { name: "Tokens de acesso" });

    // Its value, as if it had just been created here.
    await userEvent.click(screen.getByRole("button", { name: "Novo token" }));
    const form = await screen.findByRole("dialog", { name: "Novo token" });
    await userEvent.type(within(form).getByLabelText("Nome"), "Agente");
    await userEvent.click(
      within(form).getByRole("button", { name: "Criar token" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Concluir" }),
    );
    expect(await screen.findByText(MASKED)).toBeInTheDocument();

    await userEvent.click(
      within(rowOf("Agente")).getByRole("button", { name: "Revogar Agente" }),
    );
    const confirm = await screen.findByRole("alertdialog", {
      name: "Revogar token",
    });
    expect(confirm).toHaveTextContent(
      "O que usa Agente para de funcionar na hora. Não dá para desfazer.",
    );
    expect(account.revokeApiToken).not.toHaveBeenCalled();
    await userEvent.click(
      within(confirm).getByRole("button", { name: "Revogar" }),
    );
    expect(account.revokeApiToken).toHaveBeenCalledWith("t1");
    await waitFor(() =>
      expect(screen.queryByText(MASKED)).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Bearer pgo_SEU_TOKEN")).toBeInTheDocument();
  });

  it("explains MCP and REST with this deployment's values, naming no other tool", async () => {
    renderWithProviders(<ApiPage />);
    const connect = await screen.findByRole("complementary");
    // Signing in comes first: the server's URL is all the agent needs, and
    // the account and the agent are chosen on Pingo's own screen.
    expect(
      within(connect).getByRole("radio", { name: "Entrar com a conta" }),
    ).toBeChecked();
    expect(
      within(connect).getByText(
        "No seu agente, adicione um servidor MCP com esta URL:",
      ),
    ).toBeInTheDocument();
    expect(within(connect).getByText(MCP_URL)).toBeInTheDocument();
    expect(within(connect).queryByText(/Bearer/)).not.toBeInTheDocument();
    expect(
      within(connect).queryByRole("button", { name: "Mostrar token" }),
    ).not.toBeInTheDocument();

    // With a token, the MCP connects at the URL of an agent: the first one
    // until another is chosen.
    await userEvent.click(
      within(connect).getByRole("radio", { name: "Token" }),
    );
    expect(
      await within(connect).findByText(`${MCP_URL}/a/sdr-bot`),
    ).toBeInTheDocument();
    const config = () =>
      JSON.parse(
        connect.querySelector('[data-cy="connect-mcp-config"]')!.textContent,
      ) as unknown;
    expect(config()).toEqual({
      mcpServers: {
        pingo: {
          type: "http",
          url: `${MCP_URL}/a/sdr-bot`,
          headers: { Authorization: "Bearer pgo_SEU_TOKEN" },
        },
      },
    });
    expect(
      within(connect).getByRole("button", { name: "Copiar configuração" }),
    ).toBeInTheDocument();
    await userEvent.selectOptions(
      within(connect).getByRole("combobox", { name: "Agente" }),
      "Recepção",
    );
    expect(
      within(connect).getByText(`${MCP_URL}/a/recepcao`),
    ).toBeInTheDocument();
    expect(config()).toMatchObject({
      mcpServers: { pingo: { url: `${MCP_URL}/a/recepcao` } },
    });
    expect(within(connect).getByText("Authorization")).toBeInTheDocument();
    expect(
      within(connect).getByText("Bearer pgo_SEU_TOKEN"),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(DENY);

    await userEvent.click(within(connect).getByRole("radio", { name: "REST" }));
    expect(within(connect).getByText(/^curl /)).toHaveTextContent(
      `curl ${REST_URL}/devices -H "Authorization: Bearer pgo_SEU_TOKEN"`,
    );
    expect(
      within(connect).getByRole("button", { name: "Copiar comando" }),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(DENY);

    // Nor does the form that makes the token.
    await userEvent.click(screen.getByRole("button", { name: "Novo token" }));
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("radio", {
        name: "Só os escolhidos",
      }),
    );
    expect(document.body.textContent).not.toMatch(DENY);
  });

  it("names no other tool in any language", () => {
    const files = Object.entries(LOCALES);
    expect(files.length).toBeGreaterThanOrEqual(30);
    for (const [file, texts] of files) {
      const text = JSON.stringify(texts);
      for (const deny of LOCALE_DENY) {
        expect([file, deny.exec(text)?.[0]]).toEqual([file, undefined]);
      }
    }
  });

  it("downloads the collection of this deployment's REST API", async () => {
    renderWithProviders(<ApiPage />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Baixar collection" }),
    );
    expect(download.downloadJson).toHaveBeenCalledTimes(1);
    const [name, collection] = download.downloadJson.mock.calls[0]!;
    expect(name).toBe("pingo-api.postman_collection.json");
    expect(JSON.stringify(collection)).toContain(REST_URL);
  });
});
