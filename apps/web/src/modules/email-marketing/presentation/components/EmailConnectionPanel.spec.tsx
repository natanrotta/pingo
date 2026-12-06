import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ErrorCodes } from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import { renderWithProviders } from "@/test/render";
import type { EmailConnection } from "@/modules/email-marketing/domain/entities/EmailMarketing";

const repositories = vi.hoisted(() => ({
  emailConnection: {
    get: vi.fn(),
    save: vi.fn(),
    updateSender: vi.fn(),
    test: vi.fn(),
    disconnect: vi.fn(),
  },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { EmailConnectionPanel } = await import("./EmailConnectionPanel");
const { emailConnection } = repositories;

const CONNECTION: EmailConnection = {
  apiKeyLast4: "9f3a",
  fromName: "Cuidda",
  fromEmail: "contato@cuidda.digital",
  replyTo: null,
  domain: "cuidda.digital",
  domainVerifiedAt: "2026-12-01T10:00:00.000Z",
  dailyLimit: 100,
  status: "ACTIVE",
  pausedReason: null,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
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
    expect(screen.getByText("100 e-mails por dia")).toBeInTheDocument();
    expect(screen.getByText(/^cuidda\.digital · verificado em/)).toBeInTheDocument();
    expect(screen.getByText("Ativa")).toBeInTheDocument();
  });

  it("says a key MillionSend refused, and opens the form to replace it", async () => {
    emailConnection.get.mockResolvedValue({ ...CONNECTION, status: "INVALID" });
    render();
    expect(await screen.findByText("A MillionSend recusou a chave")).toBeInTheDocument();
    await userEvent.click(
      within(screen.getByRole("status")).getByRole("button", { name: "Trocar" }),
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
    expect(screen.queryByRole("button", { name: "Salvar" })).not.toBeInTheDocument();
    await userEvent.type(name, " Saúde");
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(emailConnection.updateSender).toHaveBeenCalledWith({
        fromName: "Cuidda Saúde",
        fromEmail: "contato@cuidda.digital",
        replyTo: null,
      }),
    );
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
});
