import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ErrorCodes } from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import { renderWithProviders } from "@/test/render";
import type {
  EmailConnection,
  EmailTracking,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";

const repositories = vi.hoisted(() => ({
  emailConnection: {
    get: vi.fn(),
    save: vi.fn(),
    updateSender: vi.fn(),
    test: vi.fn(),
    disconnect: vi.fn(),
    registerWebhook: vi.fn(),
    tracking: vi.fn(),
    enableTracking: vi.fn(),
  },
  emailCampaigns: { quota: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { EmailConnectionPanel } = await import("./EmailConnectionPanel");
const { emailConnection, emailCampaigns } = repositories;

const CONNECTION: EmailConnection = {
  apiKeyLast4: "9f3a",
  fromName: "Cuidda",
  fromEmail: "contato@cuidda.digital",
  replyTo: null,
  domain: "cuidda.digital",
  domainVerifiedAt: "2026-12-01T10:00:00.000Z",
  dailyLimit: 100,
  planDailyLimit: 1000,
  status: "ACTIVE",
  pausedReason: null,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
  webhook: {
    url: "https://api.pingo.app/api/webhooks/millionsend/conn-1",
    registeredAt: "2026-12-01T10:00:00.000Z",
    lastEventAt: null,
    problem: null,
    problemReason: null,
  },
  deliverabilityAlert: null,
};

const TRACKING_OFF: EmailTracking = {
  domain: "cuidda.digital",
  openTracking: false,
  clickTracking: false,
  subdomain: null,
  record: null,
  active: false,
};

const TRACKING_PENDING: EmailTracking = {
  ...TRACKING_OFF,
  openTracking: true,
  clickTracking: true,
  subdomain: "links",
  record: {
    name: "links.cuidda.digital",
    type: "CNAME",
    value: "track.millionsend-dns.com",
    status: "pending",
  },
};

const render = () => renderWithProviders(<EmailConnectionPanel />);

const fillConnect = async (apiKey: string, fromEmail: string) => {
  await userEvent.type(await screen.findByLabelText("Chave de API"), apiKey);
  await userEvent.type(screen.getByLabelText("Nome do remetente"), "Cuidda");
  await userEvent.type(screen.getByLabelText("E-mail do remetente"), fromEmail);
  await userEvent.click(screen.getByRole("button", { name: "Conectar" }));
};

beforeEach(() => {
  vi.resetAllMocks();
  emailConnection.tracking.mockResolvedValue(TRACKING_OFF);
  emailCampaigns.quota.mockResolvedValue({
    connected: true,
    sentToday: 37,
    dailyLimit: 100,
    remaining: 63,
    resetsAt: "2026-12-02T00:00:00.000Z",
    sendingCampaigns: 0,
  });
});

describe("EmailConnectionPanel", () => {
  it("connects with the key and the sender", async () => {
    emailConnection.get.mockResolvedValue(null);
    emailConnection.save.mockResolvedValue(CONNECTION);
    render();
    await fillConnect("ms_live_key", "contato@cuidda.digital");

    await waitFor(() =>
      expect(emailConnection.save).toHaveBeenCalledWith({
        apiKey: "ms_live_key",
        fromName: "Cuidda",
        fromEmail: "contato@cuidda.digital",
        replyTo: null,
      }),
    );
    expect(await screen.findByText("ms_••••9f3a")).toBeInTheDocument();
  });

  it("asks for an ms_ key before calling the API", async () => {
    emailConnection.get.mockResolvedValue(null);
    render();
    await fillConnect("sk_wrong", "contato@cuidda.digital");
    expect(
      await screen.findByText("Cole a chave de API, que começa com ms_."),
    ).toBeInTheDocument();
    expect(emailConnection.save).not.toHaveBeenCalled();
  });

  it("says a refused key on the key field", async () => {
    emailConnection.get.mockResolvedValue(null);
    emailConnection.save.mockRejectedValue(
      new AppError(
        "A MillionSend recusou a chave.",
        ErrorCodes.EMAIL_PROVIDER_KEY_INVALID,
        422,
      ),
    );
    render();
    await fillConnect("ms_bad", "contato@cuidda.digital");
    expect(
      await screen.findByText("A MillionSend recusou a chave."),
    ).toBeInTheDocument();
  });

  it("lists the domains that can send when the sender's cannot", async () => {
    emailConnection.get.mockResolvedValue(null);
    emailConnection.save.mockRejectedValue(
      new AppError(
        "O domínio não pode enviar.",
        ErrorCodes.EMAIL_PROVIDER_DOMAIN_NOT_VERIFIED,
        422,
        { sendingDomains: ["cuidda.digital"] },
      ),
    );
    render();
    await fillConnect("ms_key", "oi@acme.millionsend.email");
    expect(await screen.findByText("cuidda.digital")).toBeInTheDocument();
    expect(screen.getByText("O domínio não pode enviar.")).toBeInTheDocument();
  });

  it("shows a connection by the key's last four only, and its domain and limit", async () => {
    emailConnection.get.mockResolvedValue(CONNECTION);
    render();
    expect(await screen.findByText("ms_••••9f3a")).toBeInTheDocument();
    expect(screen.getByLabelText("Limite por dia")).toHaveValue(100);
    expect(await screen.findByText("37 de 100")).toBeInTheDocument();
    expect(screen.getByText("Sobram 63")).toBeInTheDocument();
    expect(screen.getByText(/^cuidda\.digital · verificado em/)).toBeInTheDocument();
    expect(screen.getByText("Ativa")).toBeInTheDocument();
  });

  it("says a key MillionSend refused, and opens the form to replace it", async () => {
    emailConnection.get.mockResolvedValue({ ...CONNECTION, status: "INVALID" });
    render();
    const title = await screen.findByText("A MillionSend recusou a chave");
    // The notice's own button (the key's row has another "Trocar").
    await userEvent.click(
      within(title.closest<HTMLElement>('[role="status"]')!).getByRole("button", {
        name: "Trocar",
      }),
    );
    expect(screen.getByLabelText("Chave de API")).toHaveValue("");
    expect(screen.getByLabelText("E-mail do remetente")).toHaveValue(
      "contato@cuidda.digital",
    );
  });

  it("says MillionSend paused the account's sends, and why", async () => {
    emailConnection.get.mockResolvedValue({
      ...CONNECTION,
      status: "PAUSED",
      pausedReason: "account_paused",
    });
    render();
    expect(await screen.findByText("A MillionSend pausou os envios")).toBeInTheDocument();
    expect(screen.getByText(/account_paused/)).toBeInTheDocument();
    expect(screen.getByText("Pausada")).toBeInTheDocument();
  });

  it("saves only the sender that changed", async () => {
    emailConnection.get.mockResolvedValue(CONNECTION);
    emailConnection.updateSender.mockResolvedValue({
      ...CONNECTION,
      fromName: "Cuidda Saúde",
    });
    render();
    const name = await screen.findByLabelText("Nome do remetente");
    const save = () =>
      within(document.body)
        .getAllByRole("button", { name: "Salvar" })
        .find((button) => button.getAttribute("data-cy") === "email-sender-save")!;
    expect(save()).toBeDisabled();
    await userEvent.type(name, " Saúde");
    await userEvent.click(save());
    await waitFor(() =>
      expect(emailConnection.updateSender).toHaveBeenCalledWith({
        fromName: "Cuidda Saúde",
        fromEmail: "contato@cuidda.digital",
        replyTo: null,
      }),
    );
  });

  it("saves a daily limit up to the plan's, and says the API's refusal on the field", async () => {
    emailConnection.get.mockResolvedValue(CONNECTION);
    emailConnection.updateSender.mockRejectedValue(
      new AppError("x", ErrorCodes.EMAIL_DAILY_LIMIT_ABOVE_PLAN, 422, { max: 500 }),
    );
    render();
    const field = await screen.findByLabelText("Limite por dia");
    await userEvent.clear(field);
    await userEvent.type(field, "2000");
    await userEvent.click(document.querySelector<HTMLElement>('[data-cy="email-daily-limit-save"]')!);
    expect(await screen.findByText("Escolha de 1 a 1000.")).toBeInTheDocument();
    expect(emailConnection.updateSender).not.toHaveBeenCalled();

    await userEvent.clear(field);
    await userEvent.type(field, "800");
    await userEvent.click(document.querySelector<HTMLElement>('[data-cy="email-daily-limit-save"]')!);
    await waitFor(() =>
      expect(emailConnection.updateSender).toHaveBeenCalledWith({ dailyLimit: 800 }),
    );
    expect(await screen.findByText("Escolha de 1 a 500.")).toBeInTheDocument();
  });

  it("keeps a daily limit below 1 from the API", async () => {
    emailConnection.get.mockResolvedValue(CONNECTION);
    render();
    const field = await screen.findByLabelText("Limite por dia");
    expect(field).toHaveAttribute("min", "1");
    expect(field).toHaveAttribute("max", "1000");
    await userEvent.clear(field);
    await userEvent.type(field, "0");
    await userEvent.click(document.querySelector<HTMLElement>('[data-cy="email-daily-limit-save"]')!);
    expect(await screen.findByText("Escolha de 1 a 1000.")).toBeInTheDocument();
    expect(emailConnection.updateSender).not.toHaveBeenCalled();
  });

  it("says the API's validation of the daily limit on the field", async () => {
    emailConnection.get.mockResolvedValue(CONNECTION);
    emailConnection.updateSender.mockRejectedValue(
      new AppError("x", ErrorCodes.VALIDATION_ERROR, 400, {
        fieldErrors: { dailyLimit: ["Informe um número inteiro."] },
      }),
    );
    render();
    const field = await screen.findByLabelText("Limite por dia");
    await userEvent.clear(field);
    await userEvent.type(field, "20");
    await userEvent.click(document.querySelector<HTMLElement>('[data-cy="email-daily-limit-save"]')!);
    expect(await screen.findByText("Informe um número inteiro.")).toBeInTheDocument();
  });

  it("disconnects after confirming", async () => {
    emailConnection.get.mockResolvedValue(CONNECTION);
    emailConnection.disconnect.mockResolvedValue(undefined);
    render();
    await userEvent.click(await screen.findByRole("button", { name: "Desconectar" }));
    const dialog = await screen.findByRole("alertdialog").catch(() =>
      screen.findByRole("dialog"),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Desconectar" }));
    await waitFor(() => expect(emailConnection.disconnect).toHaveBeenCalled());
    expect(await screen.findByRole("button", { name: "Conectar" })).toBeInTheDocument();
  });

  it("says when the sender's domain is no longer verified", async () => {
    emailConnection.get.mockResolvedValue({ ...CONNECTION, domainVerifiedAt: null });
    render();
    expect(await screen.findByText("cuidda.digital · não verificado")).toBeInTheDocument();
    expect(screen.getByText("Domínio não verificado")).toBeInTheDocument();
    expect(screen.queryByText(/verificado em/)).not.toBeInTheDocument();
  });

  describe("webhook", () => {
    it("shows where MillionSend delivers, the last event and the events it sends", async () => {
      emailConnection.get.mockResolvedValue({
        ...CONNECTION,
        webhook: { ...CONNECTION.webhook, lastEventAt: "2026-12-02T15:30:00.000Z" },
      });
      render();
      await screen.findByText("Eventos da MillionSend");
      const scope = within(
        document.querySelector<HTMLElement>('[data-cy="email-webhook-card"]')!,
      );
      expect(
        scope.getByText("https://api.pingo.app/api/webhooks/millionsend/conn-1"),
      ).toBeInTheDocument();
      expect(scope.getByText(/^Registrado em/)).toBeInTheDocument();
      expect(scope.getByText("email.clicked")).toBeInTheDocument();
      expect(scope.getByText("email.delivery_delayed")).toBeInTheDocument();
      expect(scope.queryByText("Nenhum evento ainda")).not.toBeInTheDocument();
    });

    it("says why it is not registered, and registers it again", async () => {
      emailConnection.get.mockResolvedValue({
        ...CONNECTION,
        webhook: {
          url: null,
          registeredAt: null,
          lastEventAt: null,
          problem: "public_url_unusable",
          problemReason: null,
        },
      });
      emailConnection.registerWebhook.mockResolvedValue(CONNECTION);
      render();
      expect(
        await screen.findByText(/A API não tem um endereço público HTTPS/),
      ).toBeInTheDocument();
      expect(screen.getByText("Não registrado")).toBeInTheDocument();
      expect(screen.getByText("Sem endereço público")).toBeInTheDocument();
      expect(screen.getByText("Nenhum evento ainda")).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Registrar de novo" }));
      await waitFor(() => expect(emailConnection.registerWebhook).toHaveBeenCalled());
      expect(
        await screen.findByText("https://api.pingo.app/api/webhooks/millionsend/conn-1"),
      ).toBeInTheDocument();
    });

    it("says MillionSend's refusal with its reason", async () => {
      emailConnection.get.mockResolvedValue({
        ...CONNECTION,
        webhook: {
          ...CONNECTION.webhook,
          registeredAt: null,
          problem: "provider_rejected",
          problemReason: "invalid_endpoint",
        },
      });
      render();
      expect(
        await screen.findByText("A MillionSend recusou o webhook (invalid_endpoint)."),
      ).toBeInTheDocument();
    });

    it("warns about deliverability, and says a pause with its rate", async () => {
      emailConnection.get.mockResolvedValue({
        ...CONNECTION,
        status: "PAUSED",
        pausedReason: "deliverability_paused",
        deliverabilityAlert: {
          kind: "paused",
          metric: "complaint_rate",
          rate: 0.002,
          limit: 0.001,
          at: "2026-12-02T15:30:00.000Z",
        },
      });
      render();
      expect(
        await screen.findByText("A MillionSend pausou os envios da conta"),
      ).toBeInTheDocument();
      expect(screen.getByText(/Taxa de spam: 0,2% \(limite 0,1%\)/)).toBeInTheDocument();
      expect(
        screen.getByText(/taxa de rejeição ou de spam acima do limite/),
      ).toBeInTheDocument();
    });

    it("leaves a pause out once the connection is active again", async () => {
      emailConnection.get.mockResolvedValue({
        ...CONNECTION,
        deliverabilityAlert: {
          kind: "paused",
          metric: "bounce_rate",
          rate: 0.06,
          limit: 0.05,
          at: "2026-12-02T15:30:00.000Z",
        },
      });
      render();
      await screen.findByText("ms_••••9f3a");
      expect(
        screen.queryByText("A MillionSend pausou os envios da conta"),
      ).not.toBeInTheDocument();
    });
  });

  describe("tracking", () => {
    it("turns tracking on and shows the CNAME to create", async () => {
      emailConnection.get.mockResolvedValue(CONNECTION);
      emailConnection.enableTracking.mockResolvedValue(TRACKING_PENDING);
      render();
      expect(await screen.findByText("Desativado")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Ativar" }));
      await waitFor(() => expect(emailConnection.enableTracking).toHaveBeenCalled());
      expect(await screen.findByText("Aguardando o DNS")).toBeInTheDocument();
      expect(screen.getByText("links.cuidda.digital")).toBeInTheDocument();
      expect(screen.getByText("track.millionsend-dns.com")).toBeInTheDocument();
      expect(screen.getByText("CNAME")).toBeInTheDocument();
      expect(screen.getByText("Pendente")).toBeInTheDocument();
    });

    it("verifies the record again with MillionSend", async () => {
      emailConnection.get.mockResolvedValue(CONNECTION);
      emailConnection.tracking
        .mockResolvedValueOnce(TRACKING_PENDING)
        .mockResolvedValueOnce({
          ...TRACKING_PENDING,
          active: true,
          record: { ...TRACKING_PENDING.record!, status: "verified" },
        });
      render();
      await userEvent.click(await screen.findByRole("button", { name: "Verificar" }));
      expect(await screen.findByText("Ativo")).toBeInTheDocument();
      expect(emailConnection.tracking).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole("button", { name: "Verificar" })).not.toBeInTheDocument();
    });

    it("says when MillionSend cannot be read", async () => {
      emailConnection.get.mockResolvedValue(CONNECTION);
      emailConnection.tracking.mockRejectedValue(new Error("down"));
      render();
      expect(
        await screen.findByText("Não foi possível ler o domínio na MillionSend."),
      ).toBeInTheDocument();
    });
  });
});
