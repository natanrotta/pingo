import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  ACCOUNT_EVENT_TYPES,
  MAX_ACCOUNT_WEBHOOKS,
  type PlatformFeature,
} from "@pingo/shared-types";
import { FeatureContext } from "@/core/access/FeatureContext";
import { renderWithProviders } from "@/test/render";
import type {
  AccountWebhook,
  AccountWebhookDelivery,
} from "@/modules/webhooks/domain/entities/AccountWebhook";

const repositories = vi.hoisted(() => ({
  accountWebhooks: {
    operations: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    test: vi.fn(),
    listFailed: vi.fn(),
    resend: vi.fn(),
  },
  pipeline: { listGroups: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));
const notify = vi.hoisted(() => ({ showSuccess: vi.fn(), showError: vi.fn() }));
vi.mock("@/shared/hooks/useNotify", () => ({ useNotify: () => notify }));

const { AccountWebhooksPanel } = await import("./AccountWebhooksPanel");
const { accountWebhooks, pipeline } = repositories;

const webhook = (overrides: Partial<AccountWebhook> = {}): AccountWebhook => ({
  id: "w1",
  url: "https://crm.example.com/hook",
  eventTypes: ["deal.won", "deal.lost"],
  pipelineIds: [],
  paused: null,
  failed: 0,
  createdAt: "2026-12-20T10:00:00.000Z",
  ...overrides,
});
const delivery = (id: string): AccountWebhookDelivery => ({
  id,
  eventType: "deal.won",
  attempts: 8,
  lastStatusCode: null,
  lastError: "timeout",
  createdAt: "2026-12-20T10:00:00.000Z",
});

const open = (features?: PlatformFeature[]) =>
  renderWithProviders(
    features ? (
      <FeatureContext.Provider value={features}>
        <AccountWebhooksPanel />
      </FeatureContext.Provider>
    ) : (
      <AccountWebhooksPanel />
    ),
  );
const row = async (address = "crm.example.com/hook") =>
  (await screen.findByText(address)).closest("li") as HTMLElement;
/** In one go: each key would draw the whole form again. */
const fill = async (field: HTMLElement, text: string) => {
  await userEvent.click(field);
  await userEvent.paste(text);
};
const choose = async (item: string) => {
  await userEvent.click(
    await screen.findByRole("button", {
      name: "Ações de crm.example.com/hook",
    }),
  );
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
};

describe("AccountWebhooksPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    accountWebhooks.list.mockResolvedValue([webhook()]);
    accountWebhooks.listFailed.mockResolvedValue([]);
    pipeline.listGroups.mockResolvedValue([
      {
        id: "g1",
        name: "Vendas",
        pipelines: [
          { id: "p1", name: "Inbound" },
          { id: "p2", name: "Outbound" },
        ],
      },
    ]);
  });

  it("creates one from the empty state and shows its secret once", async () => {
    accountWebhooks.list.mockResolvedValue([]);
    accountWebhooks.create.mockResolvedValue({
      webhook: webhook(),
      secret: "whsec_c2VjcmV0",
    });
    open();
    await userEvent.click(
      await screen.findByRole("button", { name: "Novo webhook" }),
    );
    const dialog = await screen.findByRole("dialog");
    const save = within(dialog).getByRole("button", { name: "Criar webhook" });

    await userEvent.click(save);
    expect(within(dialog).getByText("Informe uma URL https.")).toBeVisible();
    expect(
      within(dialog).getByText("Escolha pelo menos um evento."),
    ).toBeVisible();

    await fill(
      within(dialog).getByLabelText("URL"),
      "https://crm.example.com/hook",
    );
    await userEvent.click(within(dialog).getByLabelText("Negócio ganho"));
    await userEvent.click(within(dialog).getByText("Só as escolhidas"));
    await userEvent.click(
      await within(dialog).findByLabelText("Vendas · Outbound"),
    );
    await userEvent.click(save);
    await waitFor(() => expect(accountWebhooks.create).toHaveBeenCalledTimes(1));
    expect(accountWebhooks.create).toHaveBeenCalledWith({
      url: "https://crm.example.com/hook",
      eventTypes: ["deal.won"],
      pipelineIds: ["p2"],
    });
    expect(await screen.findByText("whsec_c2VjcmV0")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Concluir" }));
    await waitFor(() =>
      expect(screen.queryByText("whsec_c2VjcmV0")).toBeNull(),
    );
  }, 15000);

  it("offers only the events of the account's modules, a group in one click", async () => {
    accountWebhooks.update.mockResolvedValue({ webhook: webhook() });
    open(["CONTACTS", "TAGS"]);
    await choose("Editar");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByLabelText("Negócio ganho")).toBeNull();
    const contacts = within(
      within(dialog).getByRole("group", { name: "Contatos" }),
    );
    const total = contacts.getAllByRole("checkbox").length;
    expect(contacts.getByText(`0 de ${total}`)).toBeVisible();
    await userEvent.click(contacts.getByLabelText("Contato criado"));
    expect(contacts.getByText(`1 de ${total}`)).toBeVisible();
    // What the account has no module for stays as it was saved.
    await userEvent.click(
      within(dialog).getByRole("button", {
        name: "Marcar todos de Contatos",
      }),
    );
    expect(contacts.getByText(`${total} de ${total}`)).toBeVisible();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Salvar" }),
    );
    const [id, input] = accountWebhooks.update.mock.calls[0]!;
    expect(id).toBe("w1");
    expect(input.eventTypes).toEqual([
      "deal.won",
      "deal.lost",
      ...ACCOUNT_EVENT_TYPES.filter((type) => type.startsWith("contact.")),
    ]);
    expect(pipeline.listGroups).not.toHaveBeenCalled();
  });

  it("shows the new secret of another URL, once", async () => {
    const url = "https://new.example.com/hook";
    accountWebhooks.update.mockResolvedValue({
      webhook: webhook({ url }),
      secret: "whsec_bmV3",
    });
    open();
    await choose("Editar");
    const dialog = await screen.findByRole("dialog");
    const hint =
      "Uma nova URL recebe um novo segredo ao salvar. Ao trocar a URL, as entregas pendentes seguem para o novo destino com as tentativas já usadas.";
    expect(within(dialog).queryByText(hint)).toBeNull();
    const field = within(dialog).getByLabelText("URL");
    await userEvent.clear(field);
    await fill(field, url);
    expect(within(dialog).getByText(hint)).toBeVisible();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Salvar" }),
    );
    expect(await screen.findByText("whsec_bmV3")).toBeInTheDocument();
    expect(screen.getByText("Novo segredo")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Concluir" }));
    await waitFor(() => expect(screen.queryByText("whsec_bmV3")).toBeNull());
  });

  it("says that a chosen pipeline was deleted, and lets go of it", async () => {
    accountWebhooks.list.mockResolvedValue([
      webhook({ pipelineIds: ["p1", "gone"] }),
    ]);
    accountWebhooks.update.mockResolvedValue({ webhook: webhook() });
    open();
    await choose("Editar");
    const dialog = await screen.findByRole("dialog");
    const notice = /Uma origem escolhida foi apagada/;
    expect(await within(dialog).findByText(notice)).toBeVisible();
    await userEvent.click(within(dialog).getByLabelText("Vendas · Outbound"));
    expect(within(dialog).queryByText(notice)).toBeNull();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Salvar" }),
    );
    expect(accountWebhooks.update.mock.calls[0]![1].pipelineIds).toEqual([
      "p1",
      "p2",
    ]);
  });

  it("tests, pauses and deletes from the menu", async () => {
    accountWebhooks.test.mockResolvedValueOnce({
      delivered: false,
      statusCode: null,
      error: "timeout",
      latencyMs: null,
    });
    accountWebhooks.update.mockResolvedValue({
      webhook: webhook({
        paused: { at: "2026-12-21T10:00:00.000Z", reason: "manual" },
      }),
    });
    accountWebhooks.delete.mockResolvedValue(undefined);
    open();

    await choose("Testar");
    expect(accountWebhooks.test).toHaveBeenCalledWith("w1", "deal.won");
    await waitFor(() =>
      expect(notify.showError).toHaveBeenCalledWith(
        null,
        "Teste falhou · Negócio ganho · o destino demorou demais",
      ),
    );

    await choose("Pausar");
    expect(accountWebhooks.update).toHaveBeenCalledWith("w1", {
      paused: true,
    });

    await choose("Excluir");
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("https://crm.example.com/hook");
    await userEvent.click(
      within(confirm).getByRole("button", { name: "Excluir" }),
    );
    expect(accountWebhooks.delete).toHaveBeenCalledWith("w1");
  });

  it("says why Pingo paused one, and starts it again", async () => {
    accountWebhooks.list.mockResolvedValue([
      webhook({
        paused: { at: "2026-12-21T10:00:00.000Z", reason: "failures" },
      }),
    ]);
    accountWebhooks.update.mockResolvedValue({ webhook: webhook() });
    open();
    const item = await row();
    expect(item).toHaveTextContent("Pausado");
    expect(item).toHaveTextContent(/muitas entregas seguidas falharam/);
    await userEvent.click(
      within(item).getByRole("button", {
        name: "Retomar crm.example.com/hook",
      }),
    );
    expect(accountWebhooks.update).toHaveBeenCalledWith("w1", {
      paused: false,
    });
  });

  it("lists what failed, and sends one or all again", async () => {
    accountWebhooks.list.mockResolvedValue([webhook({ failed: 2 })]);
    accountWebhooks.listFailed.mockResolvedValue([
      delivery("d1"),
      delivery("d2"),
    ]);
    accountWebhooks.resend.mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    open();
    await userEvent.click(
      await screen.findByRole("button", { name: "2 falhas" }),
    );
    const dialog = await screen.findByRole("dialog");
    const [first] = await within(dialog).findAllByRole("button", {
      name: "Reenviar",
    });
    expect(dialog).toHaveTextContent(/8 tentativas · o destino demorou demais/);
    await userEvent.click(first!);
    expect(accountWebhooks.resend).toHaveBeenLastCalledWith("w1", "d1");
    const all = within(dialog).getByRole("button", { name: "Reenviar todas" });
    await waitFor(() => expect(all).toBeEnabled());
    await userEvent.click(all);
    expect(accountWebhooks.resend).toHaveBeenCalledTimes(1);
    expect(dialog).toHaveTextContent("Total previsto de 2 entregas");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Confirmar reenvio" }),
    );
    expect(accountWebhooks.resend).toHaveBeenLastCalledWith("w1", undefined);
    await waitFor(() =>
      expect(notify.showSuccess).toHaveBeenLastCalledWith(
        "2 entregas de volta na fila.",
      ),
    );
  });

  it("does not resend while it is paused", async () => {
    accountWebhooks.list.mockResolvedValue([
      webhook({
        failed: 1,
        paused: { at: "2026-12-21T10:00:00.000Z", reason: "gone" },
      }),
    ]);
    accountWebhooks.listFailed.mockResolvedValue([delivery("d1")]);
    open();
    await userEvent.click(
      await screen.findByRole("button", { name: "1 falha" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      await within(dialog).findByRole("button", { name: "Reenviar" }),
    ).toBeDisabled();
    expect(
      within(dialog).getByRole("button", { name: "Reenviar todas" }),
    ).toBeDisabled();
  });

  it("stops at the limit, and reads again after an error", async () => {
    accountWebhooks.list.mockRejectedValueOnce(new Error("down"));
    accountWebhooks.list.mockResolvedValue(
      Array.from({ length: MAX_ACCOUNT_WEBHOOKS }, (_, index) =>
        webhook({ id: `w${index}`, url: `https://e${index}.com` }),
      ),
    );
    open();
    await userEvent.click(
      await screen.findByRole("button", { name: "Tentar de novo" }),
    );
    expect(await row("e0.com")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Novo webhook" })).toBeDisabled();
  });

  it("loads operations on demand, traces an event and clears the filter", async () => {
    const page = {
      observedAt: new Date().toISOString(),
      oldestPendingAt: null,
      counts: { pending: 1 },
      hasMore: false,
    };
    accountWebhooks.operations
      .mockResolvedValue({ ...page, items: [] })
      .mockResolvedValueOnce({
        ...page,
        items: [
          {
            id: "delivery",
            eventId: "evt_1",
            state: "blocked",
            blockedBy: "holding",
            destination: "account",
            destinationId: "w1",
            at: page.observedAt,
            attempt: 1,
            cycle: 1,
          },
        ],
      });
    open();
    await row();
    expect(accountWebhooks.operations).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Ver operação" }));
    expect(await screen.findByText("Aguarda a entrega holding")).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", { name: "Ver tentativas" }),
    );
    expect(
      await screen.findByText("Nenhum registro encontrado."),
    ).toBeVisible();
    expect(accountWebhooks.operations).toHaveBeenLastCalledWith(
      { view: "history", eventId: "evt_1" },
      expect.anything(),
    );
    await userEvent.click(screen.getByRole("button", { name: "Limpar" }));
    expect(accountWebhooks.operations).toHaveBeenLastCalledWith(
      { view: "history" },
      expect.anything(),
    );
  });
});
