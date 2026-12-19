import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AppError } from "@/core/errors/AppError";
import { makeAiNoticeSettings } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const aiNotices = vi.hoisted(() => ({
  get: vi.fn(),
  update: vi.fn(),
  connectNotifier: vi.fn(),
  getNotifierQr: vi.fn(),
  removeNotifier: vi.fn(),
  sendCode: vi.fn(),
  confirmCode: vi.fn(),
  preview: vi.fn(),
}));
vi.mock("@/core/di/repositories", () => ({ repositories: { aiNotices } }));

const toasts = vi.hoisted(() => ({ create: vi.fn(), isVisible: () => false }));
vi.mock("@/components/ui/toaster", () => ({
  toaster: toasts,
  Toaster: () => null,
}));
// jsdom has no canvas to draw the code on.
vi.mock("qrcode", () => ({
  default: { toDataURL: () => Promise.resolve("data:image/png;base64,QR") },
}));

const { ApprovalsPanel } = await import("./ApprovalsPanel");

const NO_NOTIFIER = makeAiNoticeSettings({ notifier: null });
const NO_PHONE = makeAiNoticeSettings({ phone: null, phoneVerifiedAt: null });

const renderPanel = async (settings = makeAiNoticeSettings()) => {
  aiNotices.get.mockResolvedValue(settings);
  renderWithProviders(<ApprovalsPanel />);
  await screen.findByRole("heading", { name: "WhatsApp de avisos" });
};
const section = (name: string) =>
  screen.getByRole("heading", { name }).closest("section") as HTMLElement;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const toastTitles = () =>
  toasts.create.mock.calls.map(([toast]) => toast.title);
const toastDescriptions = () =>
  toasts.create.mock.calls.map(([toast]) => toast.description);

beforeEach(() => {
  vi.clearAllMocks();
  aiNotices.preview.mockResolvedValue({ text: "*SDR Bot* precisa de você" });
});

describe("ApprovalsPanel: loading", () => {
  it("shows skeletons while it loads", () => {
    aiNotices.get.mockReturnValue(new Promise(() => undefined));
    const { container } = renderWithProviders(<ApprovalsPanel />);
    expect(
      container.querySelector('[data-cy="approvals-skeleton"]'),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Seu número" })).toBeNull();
  });

  it("says so when the settings cannot be read, and reads them again", async () => {
    aiNotices.get.mockRejectedValueOnce(new Error("down"));
    aiNotices.get.mockResolvedValue(makeAiNoticeSettings());
    renderWithProviders(<ApprovalsPanel />);

    expect(
      await screen.findByText("Não foi possível carregar as aprovações"),
    ).toBeInTheDocument();
    await userEvent.click(button("Tentar de novo"));

    for (const name of [
      "WhatsApp de avisos",
      "Seu número",
      "O que chega",
      "Mensagem de aprovação",
    ]) {
      expect(
        await screen.findByRole("heading", { name }),
      ).toBeInTheDocument();
    }
  });
});

describe("ApprovalsPanel: WhatsApp de avisos", () => {
  it("shows the connected number and since when", async () => {
    await renderPanel();
    const notifier = section("WhatsApp de avisos");

    expect(notifier).toHaveTextContent("+55 (54) 99661-2088");
    expect(within(notifier).getByText("Conectado")).toBeInTheDocument();
    expect(notifier).toHaveTextContent(/Conectado desde \d{2}\/\d{2}\/\d{4}/);
    expect(
      within(notifier).queryByRole("button", { name: "Conectar" }),
    ).toBeNull();
  });

  it("disconnects only after asking, and says where the requests stay", async () => {
    await renderPanel();
    aiNotices.removeNotifier.mockResolvedValue(NO_NOTIFIER);

    await userEvent.click(button("Desconectar"));
    expect(aiNotices.removeNotifier).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog", {
      name: "Desconectar o WhatsApp de avisos?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Desconectar" }),
    );

    expect(
      await screen.findByText(
        "Nenhum conectado. Os pedidos ficam só no painel.",
      ),
    ).toBeInTheDocument();
    expect(aiNotices.removeNotifier).toHaveBeenCalledTimes(1);
    expect(toastTitles()).toContain(
      "WhatsApp de avisos desconectado. Os pedidos ficam só no painel.",
    );
  });

  it("pairs a new one with the devices' QR step, without a webhook secret", async () => {
    await renderPanel(NO_NOTIFIER);
    const pending = makeAiNoticeSettings({
      notifier: { status: "QR_PENDING", number: null, connectedAt: null },
    });
    aiNotices.connectNotifier.mockResolvedValue(pending);
    aiNotices.getNotifierQr.mockResolvedValue({
      status: "QR_PENDING",
      qr: "2@code",
    });

    await userEvent.click(button("Conectar"));

    expect(
      await screen.findByRole("img", { name: /QR Code para parear/ }),
    ).toBeInTheDocument();
    expect(aiNotices.connectNotifier).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText("Leia com o celular do número de avisos"),
    ).toBeInTheDocument();
    expect(screen.getByText("Aparelhos conectados")).toBeInTheDocument();
    expect(
      screen.getByText("Use um número que não esteja em Dispositivos."),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Segredo do webhook")).toBeNull();

    // The phone read it: the number shows once the settings say so too.
    aiNotices.getNotifierQr.mockResolvedValue({ status: "CONNECTED", qr: null });
    aiNotices.get.mockResolvedValue(makeAiNoticeSettings());
    await userEvent.click(button("Já li o código"));

    expect(
      await within(section("WhatsApp de avisos")).findByText(
        "+55 (54) 99661-2088",
      ),
    ).toBeInTheDocument();
    expect(toastTitles()).toContain("WhatsApp de avisos conectado");
    expect(screen.queryByRole("img", { name: /QR Code/ })).toBeNull();
  });

  it("cancels a pairing and goes back to none", async () => {
    await renderPanel(NO_NOTIFIER);
    aiNotices.connectNotifier.mockResolvedValue(NO_NOTIFIER);
    aiNotices.getNotifierQr.mockResolvedValue({
      status: "QR_PENDING",
      qr: "2@code",
    });

    await userEvent.click(button("Conectar"));
    await screen.findByRole("img", { name: /QR Code para parear/ });
    await userEvent.click(
      within(section("WhatsApp de avisos")).getByRole("button", {
        name: "Cancelar",
      }),
    );

    expect(button("Conectar")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /QR Code/ })).toBeNull();
  });

  it("offers a retry when the pairing cannot start", async () => {
    await renderPanel(NO_NOTIFIER);
    aiNotices.connectNotifier.mockRejectedValue(
      new AppError("Falhou", "INTERNAL", 500),
    );

    await userEvent.click(button("Conectar"));

    expect(
      await screen.findByText("Não foi possível iniciar a conexão."),
    ).toBeInTheDocument();
    expect(toastDescriptions()).toContain("Falhou");
    expect(button("Tentar de novo")).toBeInTheDocument();
  });

  it("offers to reconnect a number that dropped", async () => {
    await renderPanel(
      makeAiNoticeSettings({
        notifier: {
          status: "DISCONNECTED",
          number: "5554996612088",
          connectedAt: null,
        },
      }),
    );
    const notifier = section("WhatsApp de avisos");

    expect(within(notifier).getByText("Desconectado")).toBeInTheDocument();
    expect(
      within(notifier).getByRole("button", { name: "Reconectar" }),
    ).toBeInTheDocument();
  });
});

describe("ApprovalsPanel: Seu número", () => {
  it("shows the verified number and who it receives from", async () => {
    await renderPanel();
    const phone = section("Seu número");

    expect(phone).toHaveTextContent("+55 (54) 99999-0000");
    expect(within(phone).getByText("Verificado")).toBeInTheDocument();
    expect(phone).toHaveTextContent(
      "Recebe de +55 (54) 99661-2088, o WhatsApp de avisos.",
    );
    expect(within(phone).queryByLabelText("Número com DDD")).toBeNull();
  });

  it("verifies a number: the code goes out, then is confirmed", async () => {
    await renderPanel(NO_PHONE);
    aiNotices.sendCode.mockResolvedValue({
      ...NO_PHONE,
      pendingPhone: "5554999990000",
    });
    aiNotices.confirmCode.mockResolvedValue(makeAiNoticeSettings());

    expect(button("Enviar código")).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Número com DDD"), "54999990000");
    expect(screen.queryByLabelText("Código recebido")).toBeNull();
    await userEvent.click(button("Enviar código"));

    const code = await screen.findByLabelText("Código recebido");
    expect(aiNotices.sendCode).toHaveBeenCalledWith("5554999990000");
    expect(toastTitles()).toContain("Código enviado pelo WhatsApp de avisos");
    expect(button("Reenviar código")).toBeInTheDocument();
    expect(button("Confirmar")).toBeDisabled();

    await userEvent.type(code, "12a3456789");
    expect(code).toHaveValue("123456");
    await userEvent.click(button("Confirmar"));

    expect(
      await within(section("Seu número")).findByText("Verificado"),
    ).toBeInTheDocument();
    expect(aiNotices.confirmCode).toHaveBeenCalledWith("123456");
    expect(toastTitles()).toContain("Número verificado");
  });

  it("reports a wrong code and keeps the step open", async () => {
    await renderPanel({ ...NO_PHONE, pendingPhone: "5554999990000" });
    aiNotices.confirmCode.mockRejectedValue(
      new AppError("Código incorreto.", "AI_NOTICE_CODE_INVALID", 400),
    );

    // A code that still waits opens on its step, with its number.
    expect(screen.getByLabelText("Número com DDD")).toHaveValue(
      "+55 (54) 99999-0000",
    );
    await userEvent.type(screen.getByLabelText("Código recebido"), "000000");
    await userEvent.click(button("Confirmar"));

    await waitFor(() =>
      expect(toastDescriptions()).toContain("Código incorreto."),
    );
    expect(screen.getByLabelText("Código recebido")).toBeInTheDocument();
    expect(within(section("Seu número")).queryByText("Verificado")).toBeNull();
  });

  it("asks for the notifier before sending a code", async () => {
    await renderPanel({ ...NO_PHONE, notifier: null });
    const phone = section("Seu número");

    expect(phone).toHaveTextContent(
      "Conecte o WhatsApp de avisos antes. É ele que manda o código.",
    );
    await userEvent.type(screen.getByLabelText("Número com DDD"), "54999990000");
    expect(button("Enviar código")).toBeDisabled();
  });

  it("replaces a verified number only by verifying again, and can give up", async () => {
    await renderPanel();
    const phone = section("Seu número");

    await userEvent.click(within(phone).getByRole("button", { name: "Trocar" }));
    expect(screen.getByLabelText("Número com DDD")).toHaveValue("");

    await userEvent.click(
      within(phone).getByRole("button", { name: "Cancelar" }),
    );
    expect(phone).toHaveTextContent("+55 (54) 99999-0000");
    expect(aiNotices.sendCode).not.toHaveBeenCalled();
  });
});

describe("ApprovalsPanel: O que chega", () => {
  it("saves each switch as it changes", async () => {
    await renderPanel();
    const approvals = screen.getByRole("checkbox", {
      name: "Pedidos de aprovação",
    });
    const handoffs = screen.getByRole("checkbox", { name: "Repasses" });
    expect(approvals).toBeChecked();
    expect(handoffs).not.toBeChecked();
    aiNotices.update.mockResolvedValue(
      makeAiNoticeSettings({ handoffsOn: true }),
    );

    await userEvent.click(handoffs);

    await waitFor(() =>
      expect(aiNotices.update).toHaveBeenCalledWith({ handoffsOn: true }),
    );
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Repasses" })).toBeChecked(),
    );
  });

  it("is off limits without a verified number", async () => {
    await renderPanel(NO_PHONE);

    expect(
      screen.getByRole("checkbox", { name: "Pedidos de aprovação" }),
    ).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Repasses" })).toBeDisabled();
    expect(section("O que chega")).toHaveTextContent(
      "Verifique seu número para escolher o que chega no WhatsApp.",
    );
  });
});

describe("ApprovalsPanel: Mensagem de aprovação", () => {
  const body = () => screen.getByLabelText("Mensagem");

  it("saves the text and the two answers, upper-cased", async () => {
    await renderPanel();
    expect(button("Salvar")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Restaurar padrão" })).toBeNull();

    await userEvent.click(button("{link}"));
    expect(body()).toHaveValue(`${makeAiNoticeSettings().body} {link}`);
    const yes = screen.getByLabelText("Resposta para aprovar");
    await userEvent.clear(yes);
    await userEvent.type(yes, "ok");
    expect(yes).toHaveValue("OK");

    const saved = makeAiNoticeSettings({
      body: `${makeAiNoticeSettings().body} {link}`,
      bodyIsDefault: false,
      yesWord: "OK",
    });
    aiNotices.update.mockResolvedValue(saved);
    await userEvent.click(button("Salvar"));

    await waitFor(() =>
      expect(aiNotices.update).toHaveBeenCalledWith({
        body: saved.body,
        yesWord: "OK",
        noWord: "NÃO",
      }),
    );
    await waitFor(() => expect(button("Salvar")).toBeDisabled());
    expect(toastTitles()).toContain("Mensagem salva");
    expect(button("Restaurar padrão")).toBeInTheDocument();
  });

  it("warns about a missing required variable and does not save", async () => {
    await renderPanel();

    await userEvent.clear(body());
    await userEvent.type(body(), "Aprova? {{contexto}");

    expect(
      screen.getByText(
        "Sem {sim}, {nao} na mensagem, a pessoa não sabe o que é pedido nem o que responder.",
      ),
    ).toBeInTheDocument();
    expect(button("Salvar")).toBeDisabled();
    expect(
      await screen.findByText(
        "A prévia volta quando a mensagem tiver as variáveis que faltam.",
      ),
    ).toBeInTheDocument();
  });

  it("restores the default message by sending nulls", async () => {
    await renderPanel(
      makeAiNoticeSettings({
        body: "{contexto} {sim} {nao}",
        bodyIsDefault: false,
        yesWord: "OK",
      }),
    );
    aiNotices.update.mockResolvedValue(makeAiNoticeSettings());

    await userEvent.click(button("Restaurar padrão"));

    await waitFor(() => expect(body()).toHaveValue(makeAiNoticeSettings().body));
    expect(aiNotices.update).toHaveBeenCalledWith({
      body: null,
      yesWord: null,
      noWord: null,
    });
    expect(screen.getByLabelText("Resposta para aprovar")).toHaveValue("SIM");
    expect(toastTitles()).toContain("Mensagem padrão restaurada");
    expect(screen.queryByRole("button", { name: "Restaurar padrão" })).toBeNull();
  });

  it("previews each type: the approval with what is on the form, in bold where marked", async () => {
    await renderPanel();
    const preview = screen.getByRole("region", {
      name: "Prévia da mensagem no WhatsApp",
    });

    const bold = await within(preview).findByText("SDR Bot");
    expect(bold.tagName).toBe("STRONG");
    expect(preview).toHaveTextContent("SDR Bot precisa de você");
    expect(aiNotices.preview).toHaveBeenLastCalledWith(
      {
        type: "approval",
        body: makeAiNoticeSettings().body,
        yesWord: "SIM",
        noWord: "NÃO",
      },
      expect.anything(),
    );
    // The answer that approves, as the person would send it.
    expect(within(preview).getByText("SIM")).toBeInTheDocument();

    await userEvent.click(
      within(preview).getByRole("radio", { name: "Recusar" }),
    );
    expect(within(preview).getByText("NÃO")).toBeInTheDocument();
    expect(within(preview).queryByText("SIM")).toBeNull();
    expect(preview).toHaveTextContent("O pedido é recusado");
    expect(aiNotices.update).not.toHaveBeenCalled();

    aiNotices.preview.mockResolvedValue({ text: "Bruno pediu uma pessoa" });
    await userEvent.click(screen.getByRole("radio", { name: "Repasse" }));
    expect(
      await within(preview).findByText("Bruno pediu uma pessoa"),
    ).toBeInTheDocument();
    expect(aiNotices.preview).toHaveBeenLastCalledWith(
      { type: "handoff" },
      expect.anything(),
    );

    aiNotices.preview.mockResolvedValue({ text: "A campanha falhou" });
    await userEvent.click(screen.getByRole("radio", { name: "Falha" }));
    expect(
      await within(preview).findByText("A campanha falhou"),
    ).toBeInTheDocument();
    expect(aiNotices.preview).toHaveBeenLastCalledWith(
      { type: "failure" },
      expect.anything(),
    );
  });

  it("shows why a preview could not be built", async () => {
    aiNotices.preview.mockRejectedValue(
      new AppError("Variável desconhecida.", "AI_NOTICE_BODY_INVALID", 400),
    );
    await renderPanel();

    expect(
      await screen.findByText("Não foi possível montar a prévia"),
    ).toBeInTheDocument();
    expect(screen.getByText("Variável desconhecida.")).toBeInTheDocument();
  });
});
