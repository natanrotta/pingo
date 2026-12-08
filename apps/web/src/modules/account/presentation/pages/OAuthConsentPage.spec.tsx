import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  OAuthConsentAgentDTO,
  OAuthConsentPreviewDTO,
} from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  account: { previewOAuthConsent: vi.fn(), decideOAuthConsent: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { OAuthConsentPage } = await import("./OAuthConsentPage");
const { account } = repositories;

const PARAMS = {
  response_type: "code",
  client_id: "mcp_0123",
  redirect_uri: "https://app.example/callback",
  state: "st 1",
  code_challenge: "c".repeat(43),
  code_challenge_method: "S256",
  resource: "https://api.pingo.test/api/mcp",
};
const URL_OF = (extra: Record<string, string> = {}) =>
  `/oauth/consent?${new URLSearchParams({ ...PARAMS, ...extra })}`;
const BACK = "https://app.example/callback?code=pgc_x&state=st+1";

const agent = (
  overrides: Partial<OAuthConsentAgentDTO> = {},
): OAuthConsentAgentDTO => ({
  id: "a1",
  key: "sdr-bot",
  name: "SDR Bot",
  color: 0,
  active: true,
  ...overrides,
});
const preview = (
  overrides: Partial<OAuthConsentPreviewDTO> = {},
): OAuthConsentPreviewDTO => ({
  client: {
    name: "Assistente",
    kind: "registered",
    uri: null,
    redirectHost: "app.example",
  },
  resource: PARAMS.resource,
  agents: [
    agent(),
    agent({ id: "a2", key: "recepcao", name: "Recepção", color: 1 }),
    agent({ id: "a3", key: "antigo", name: "Antigo", active: false }),
  ],
  requestedAgentKey: null,
  lockedAgentId: null,
  ...overrides,
});

const assign = vi.fn();
const approve = () => screen.getByRole("button", { name: "Autorizar" });
const deny = () => screen.getByRole("button", { name: "Negar" });

describe("OAuthConsentPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    account.previewOAuthConsent.mockResolvedValue(preview());
    account.decideOAuthConsent.mockResolvedValue({ redirectUrl: BACK });
    vi.stubGlobal("location", { ...window.location, assign });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks the API about the request of the URL, unchanged and nothing else", async () => {
    renderWithProviders(<OAuthConsentPage />, {
      initialEntries: [URL_OF({ extra: "ignored" })],
    });
    await screen.findByRole("heading", {
      name: "Assistente quer se conectar",
    });
    expect(account.previewOAuthConsent).toHaveBeenCalledTimes(1);
    expect(account.previewOAuthConsent.mock.calls[0]![0]).toEqual(PARAMS);
  });

  it("shows the application's name as not verified, and where the user goes back to", async () => {
    renderWithProviders(<OAuthConsentPage />, { initialEntries: [URL_OF()] });
    await screen.findByRole("heading", {
      name: "Assistente quer se conectar",
    });
    const client = screen
      .getAllByText("Assistente")
      .map((node) => node.closest('[data-cy="oauth-consent-client"]'))
      .find(Boolean) as HTMLElement;
    expect(client).toHaveTextContent("Não verificado");
    expect(client).toHaveTextContent("você volta para app.example");
    expect(client).toHaveTextContent(
      "O nome foi informado pelo próprio aplicativo",
    );
  });

  it("approves only after an agent is chosen, as that agent, and follows the answer out", async () => {
    renderWithProviders(<OAuthConsentPage />, { initialEntries: [URL_OF()] });
    const group = await screen.findByRole("radiogroup", {
      name: "Conectar como",
    });
    expect(within(group).getAllByRole("radio")).toHaveLength(3);
    expect(approve()).toBeDisabled();

    await userEvent.click(
      within(group).getByRole("radio", { name: /Recepção/ }),
    );
    expect(
      within(group).getByRole("radio", { name: /Recepção/ }),
    ).toBeChecked();
    await userEvent.click(approve());

    await waitFor(() => expect(assign).toHaveBeenCalledWith(BACK));
    expect(account.decideOAuthConsent).toHaveBeenCalledWith({
      params: PARAMS,
      decision: "approve",
      agentId: "a2",
    });
  });

  it("never offers an agent that is turned off", async () => {
    renderWithProviders(<OAuthConsentPage />, { initialEntries: [URL_OF()] });
    const off = await screen.findByRole("radio", { name: /Antigo/ });
    expect(off).toBeDisabled();
    expect(off).toHaveTextContent("Desligado");
  });

  it("denies with no agent, and follows the refusal back to the application", async () => {
    const refusal = "https://app.example/callback?error=access_denied";
    account.decideOAuthConsent.mockResolvedValue({ redirectUrl: refusal });
    renderWithProviders(<OAuthConsentPage />, { initialEntries: [URL_OF()] });
    await screen.findByRole("radiogroup");

    await userEvent.click(deny());

    await waitFor(() => expect(assign).toHaveBeenCalledWith(refusal));
    expect(account.decideOAuthConsent).toHaveBeenCalledWith({
      params: PARAMS,
      decision: "deny",
    });
  });

  it("at the URL of one agent, the connection can only be that agent", async () => {
    account.previewOAuthConsent.mockResolvedValue(
      preview({ requestedAgentKey: "recepcao", lockedAgentId: "a2" }),
    );
    renderWithProviders(<OAuthConsentPage />, { initialEntries: [URL_OF()] });

    const only = await screen.findByRole("radio");
    expect(only).toHaveTextContent("Recepção");
    expect(only).toBeChecked();
    expect(
      screen.getByText(/Este endereço de conexão é deste agente/),
    ).toBeInTheDocument();

    await userEvent.click(approve());
    await waitFor(() =>
      expect(account.decideOAuthConsent).toHaveBeenCalledWith(
        expect.objectContaining({ decision: "approve", agentId: "a2" }),
      ),
    );
  });

  it.each([
    [
      "no agent has the key of the URL",
      preview({ requestedAgentKey: "fantasma", lockedAgentId: null }),
      "Nenhum agente tem a chave fantasma",
    ],
    [
      "the agent of the URL is turned off",
      preview({ requestedAgentKey: "antigo", lockedAgentId: "a3" }),
      "Desligado",
    ],
    [
      "the account has no agent",
      preview({ agents: [] }),
      "Nenhum agente ainda",
    ],
  ])("cannot approve when %s, only deny", async (_label, data, text) => {
    account.previewOAuthConsent.mockResolvedValue(data);
    renderWithProviders(<OAuthConsentPage />, { initialEntries: [URL_OF()] });

    expect(await screen.findByText(new RegExp(text))).toBeInTheDocument();
    expect(approve()).toBeDisabled();
    expect(deny()).toBeEnabled();
  });

  it("goes nowhere that is not a web address, whatever the answer says", async () => {
    account.decideOAuthConsent.mockResolvedValue({
      redirectUrl: "javascript:alert(1)",
    });
    renderWithProviders(<OAuthConsentPage />, { initialEntries: [URL_OF()] });
    await screen.findByRole("radiogroup");

    await userEvent.click(deny());

    expect(
      await screen.findByText(/o endereço de retorno não é válido/),
    ).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it("stays on the screen when the decision fails, so the user can try again", async () => {
    account.decideOAuthConsent.mockRejectedValue(
      new AppError("Este agente está desligado", "AGENT_INACTIVE", 403),
    );
    renderWithProviders(<OAuthConsentPage />, { initialEntries: [URL_OF()] });
    await userEvent.click(
      await screen.findByRole("radio", { name: /SDR Bot/ }),
    );
    await userEvent.click(approve());

    await waitFor(() =>
      expect(account.decideOAuthConsent).toHaveBeenCalledTimes(1),
    );
    await waitFor(() => expect(approve()).toBeEnabled());
    expect(deny()).toBeEnabled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("shows why the API refused the request, and offers no decision", async () => {
    account.previewOAuthConsent.mockRejectedValue(
      new AppError(
        "O endereço de retorno não pertence a este aplicativo",
        "OAUTH_REDIRECT_URI_INVALID",
        400,
      ),
    );
    renderWithProviders(<OAuthConsentPage />, { initialEntries: [URL_OF()] });

    expect(
      await screen.findByRole("heading", { name: "Não foi possível conectar" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("O endereço de retorno não pertence a este aplicativo"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it.each([
    ["OAUTH_CLIENT_INVALID", "Não reconhecemos o aplicativo que pediu acesso."],
    [
      "<img src=x onerror=alert(1)>",
      "O pedido de acesso é inválido ou está incompleto.",
    ],
  ])(
    "a refusal in the URL (%s) is told in our own words, without asking the API",
    async (error, text) => {
      renderWithProviders(<OAuthConsentPage />, {
        initialEntries: [`/oauth/consent?${new URLSearchParams({ error })}`],
      });

      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(screen.queryByText(/onerror/)).not.toBeInTheDocument();
      expect(account.previewOAuthConsent).not.toHaveBeenCalled();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    },
  );
});
