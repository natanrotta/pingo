import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  PipelineDetail,
  PipelineGroupWithPipelines,
  PipelineWebhook,
} from "@/modules/pipeline/domain/entities/Pipeline";
import type { TagWithCount } from "@/modules/contacts";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  pipeline: {
    listWebhooks: vi.fn(),
    createWebhook: vi.fn(),
    updateWebhook: vi.fn(),
    setWebhookActive: vi.fn(),
    deleteWebhook: vi.fn(),
    testWebhook: vi.fn(),
    getPipeline: vi.fn(),
  },
  tags: { page: vi.fn(), create: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { PipelineWebhooksModal } = await import("./PipelineWebhooksModal");
const { pipeline } = repositories;

const detail: PipelineDetail = {
  pipeline: { id: "p1", groupId: "g1", name: "Inbound", position: 0 },
  group: {
    id: "g1",
    name: "Geral",
    color: "gray",
    emoji: "🚀",
    isDefault: true,
    position: 0,
  },
  stages: [
    {
      id: "s0",
      pipelineId: "p1",
      name: "Base",
      color: "gray",
      kind: "ENTRY",
      position: 0,
      dealCount: 0,
    },
    {
      id: "s1",
      pipelineId: "p1",
      name: "Qualificação",
      color: "blue",
      kind: "CUSTOM",
      position: 1,
      dealCount: 0,
    },
    {
      id: "s2",
      pipelineId: "p1",
      name: "Concluído",
      color: "green",
      kind: "EXIT",
      position: 2,
      dealCount: 0,
    },
  ],
};

const groups: PipelineGroupWithPipelines[] = [
  {
    ...detail.group,
    pipelines: [{ ...detail.pipeline, dealCount: 0, stageCount: 3 }],
  },
];

const lead: TagWithCount = {
  id: "t1",
  label: "Lead",
  color: "blue",
  contactCount: 2,
};

const site: PipelineWebhook = {
  id: "w1",
  pipelineId: "p1",
  publicId: "wh_k2f9x7qa",
  name: "Formulário do site",
  mode: "CONTACT_AND_DEAL",
  stageId: "s1",
  fields: [
    { key: "nome", field: "name" },
    { key: "telefone", field: "phone" },
    { key: "email", field: "email" },
  ],
  contactTagIds: ["t1"],
  dealTagIds: [],
  reuseContact: true,
  isActive: true,
  token: "whsec_4Rk9pQ2xVt7mLs8D",
  receivedCount: 38,
  lastReceivedAt: new Date(Date.now() - 42 * 60_000).toISOString(),
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
};

const fair: PipelineWebhook = {
  ...site,
  id: "w2",
  publicId: "wh_fair",
  name: "Landing Feira SP",
  mode: "CONTACT",
  stageId: null,
  fields: [
    { key: "nome", field: "name" },
    { key: "email", field: "email" },
  ],
  isActive: false,
  token: null,
  receivedCount: 0,
  lastReceivedAt: null,
};

const render = () =>
  renderWithProviders(
    <PipelineWebhooksModal
      isOpen
      onClose={vi.fn()}
      detail={detail}
      groups={groups}
      tags={[lead]}
    />,
  );

const cy = (id: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(`[data-cy="${id}"]`);
  if (!element) throw new Error(`No [data-cy="${id}"]`);
  return element;
};
const findCy = (id: string) => waitFor(() => cy(id));

const openSite = async () => {
  render();
  await userEvent.click(
    await screen.findByRole("button", { name: "Abrir Formulário do site" }),
  );
  return findCy("pipeline-webhook-detail");
};

beforeEach(() => {
  vi.resetAllMocks();
  pipeline.listWebhooks.mockResolvedValue([site, fair]);
  repositories.tags.page.mockResolvedValue({ tags: [lead], nextCursor: null });
});

describe("PipelineWebhooksModal", () => {
  it("lists the webhooks with their counts, and turns one on with its switch", async () => {
    pipeline.setWebhookActive.mockResolvedValue({ ...fair, isActive: true });
    render();
    expect(
      await screen.findByRole("dialog", { name: "Webhooks de entrada" }),
    ).toBeInTheDocument();
    expect(await findCy("pipeline-webhook-counts")).toHaveTextContent(
      "2 webhooks • 1 ativo",
    );
    const cards = document.querySelectorAll<HTMLElement>(
      '[data-cy="pipeline-webhook-card"]',
    );
    expect(cards[0]).toHaveTextContent("38 recebidos · último há 42 min");
    expect(cards[0]).toHaveTextContent("Qualificação");
    expect(cards[1]).toHaveTextContent("Nenhum envio ainda");
    expect(cards[1]).not.toHaveTextContent("Negócio");

    pipeline.listWebhooks.mockResolvedValue([
      site,
      { ...fair, isActive: true },
    ]);
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Webhook Landing Feira SP ativo" }),
    );
    await waitFor(() =>
      expect(pipeline.setWebhookActive).toHaveBeenCalledWith("w2", true),
    );
    expect(
      await screen.findByText("2 webhooks • 2 ativos"),
    ).toBeInTheDocument();
  });

  it("says so when there is no webhook yet", async () => {
    pipeline.listWebhooks.mockResolvedValue([]);
    render();
    expect(await screen.findByText("Nenhum webhook ainda")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Novo webhook" })).toBeEnabled();
  });

  it("creates a webhook with the defaults, after asking for its name", async () => {
    pipeline.createWebhook.mockResolvedValue({
      ...site,
      id: "w3",
      name: "Site novo",
    });
    pipeline.listWebhooks.mockResolvedValue([]);
    render();
    await userEvent.click(
      await screen.findByRole("button", { name: "Novo webhook" }),
    );
    const form = await findCy("pipeline-webhook-form");
    expect(within(form).getByText("Novo webhook")).toBeInTheDocument();
    expect(cy("pipeline-webhook-summary")).toHaveTextContent(
      "Cada envio cria o contato e um negócio em Geral › Inbound › Qualificação.",
    );
    // The click that opened the form did not submit it.
    expect(within(form).queryByText("Dê um nome.")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await within(form).findByText("Dê um nome.")).toBeInTheDocument();
    expect(pipeline.createWebhook).not.toHaveBeenCalled();

    await userEvent.type(cy("pipeline-webhook-name"), "Site novo");
    pipeline.listWebhooks.mockResolvedValue([
      { ...site, id: "w3", name: "Site novo" },
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(pipeline.createWebhook).toHaveBeenCalledWith("p1", {
        name: "Site novo",
        mode: "CONTACT_AND_DEAL",
        stageId: "s1",
        fields: [
          { key: "nome", field: "name" },
          { key: "telefone", field: "phone" },
          { key: "email", field: "email" },
        ],
        contactTagIds: [],
        dealTagIds: [],
        reuseContact: true,
        requireToken: false,
      }),
    );
    // The new webhook opens, with its URL.
    expect(await findCy("pipeline-webhook-detail")).toBeInTheDocument();
  });

  it("asks for a token and makes only the contact when chosen", async () => {
    pipeline.createWebhook.mockResolvedValue({ ...fair, id: "w3" });
    render();
    await userEvent.click(
      await screen.findByRole("button", { name: "Novo webhook" }),
    );
    await findCy("pipeline-webhook-form");
    await userEvent.type(cy("pipeline-webhook-name"), "Feira");
    await userEvent.click(cy("pipeline-webhook-mode-CONTACT"));
    expect(
      document.querySelector('[data-cy="pipeline-webhook-stage"]'),
    ).toBeNull();
    expect(cy("pipeline-webhook-summary")).toHaveTextContent(
      "Cada envio cria o contato.",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Remover a linha 2" }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Exigir token" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(pipeline.createWebhook).toHaveBeenCalledWith(
        "p1",
        expect.objectContaining({
          mode: "CONTACT",
          stageId: null,
          fields: [
            { key: "nome", field: "name" },
            { key: "email", field: "email" },
          ],
          requireToken: true,
        }),
      ),
    );
  });

  it("does not save a mapping with neither the phone nor the e-mail", async () => {
    render();
    await userEvent.click(
      await screen.findByRole("button", { name: "Novo webhook" }),
    );
    await findCy("pipeline-webhook-form");
    await userEvent.type(cy("pipeline-webhook-name"), "Site");
    await userEvent.click(
      screen.getByRole("button", { name: "Remover a linha 3" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Remover a linha 2" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(
      await screen.findByText(
        "Mapeie o telefone ou o e-mail: sem eles não há como criar o contato.",
      ),
    ).toBeInTheDocument();
    expect(pipeline.createWebhook).not.toHaveBeenCalled();
  });

  it("shows a webhook's URL, token and example, and edits it", async () => {
    pipeline.updateWebhook.mockResolvedValue({ ...site, name: "Site 2" });
    const view = await openSite();
    expect(view).toHaveTextContent("Reaproveita o existente");
    expect(view).toHaveTextContent("Geral › Inbound");
    expect(view).toHaveTextContent("/hooks/wh_k2f9x7qa");
    expect(view).toHaveTextContent("whsec_4Rk9pQ2xVt7mLs8D");
    expect(cy("pipeline-webhook-example")).toHaveTextContent(
      "Authorization: Bearer whsec_4Rk9pQ2xVt7mLs8D",
    );
    expect(cy("pipeline-webhook-example")).toHaveTextContent(
      '"telefone": "+5548999998888"',
    );

    await userEvent.click(screen.getByRole("button", { name: "Editar" }));
    const form = await findCy("pipeline-webhook-form");
    expect(within(form).getByText("Editar webhook")).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "Exigir token" }),
    ).toBeChecked();
    const name = cy("pipeline-webhook-name");
    await userEvent.clear(name);
    await userEvent.type(name, "Site 2");
    pipeline.listWebhooks.mockResolvedValue([
      { ...site, name: "Site 2" },
      fair,
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(pipeline.updateWebhook).toHaveBeenCalledWith("w1", {
        name: "Site 2",
        mode: "CONTACT_AND_DEAL",
        stageId: "s1",
        fields: site.fields,
        contactTagIds: ["t1"],
        dealTagIds: [],
        reuseContact: true,
        requireToken: true,
      }),
    );
    expect(await findCy("pipeline-webhook-detail")).toHaveTextContent("Site 2");
  });

  it("deletes a webhook after a confirmation", async () => {
    pipeline.deleteWebhook.mockResolvedValue(undefined);
    await openSite();
    await userEvent.click(screen.getByRole("button", { name: "Excluir" }));
    const confirm = await screen.findByRole("alertdialog", {
      name: "Excluir o webhook Formulário do site?",
    });
    pipeline.listWebhooks.mockResolvedValue([fair]);
    await userEvent.click(
      within(confirm).getByRole("button", { name: "Excluir webhook" }),
    );
    await waitFor(() =>
      expect(pipeline.deleteWebhook).toHaveBeenCalledWith("w1"),
    );
    expect(await findCy("pipeline-webhook-counts")).toHaveTextContent(
      "1 webhook • nenhum ativo",
    );
  });

  it("simulates the example and shows what it would make", async () => {
    pipeline.testWebhook.mockResolvedValue({
      contact: {
        name: "Ana Souza",
        phone: "+5548999998888",
        email: "ana@exemplo.com",
      },
      existingContactName: "Ana S.",
      deal: { pipelineName: "Inbound", stageName: "Qualificação" },
      ignoredKeys: ["utm"],
      error: null,
    });
    await openSite();
    await userEvent.click(screen.getByRole("button", { name: "Enviar teste" }));
    await waitFor(() =>
      expect(pipeline.testWebhook).toHaveBeenCalledWith("w1", {
        nome: "Ana Souza",
        telefone: "+5548999998888",
        email: "ana@exemplo.com",
      }),
    );
    const result = await findCy("pipeline-webhook-test-result");
    expect(result).toHaveTextContent("Teste simulado");
    expect(result).toHaveTextContent("Reaproveita Ana S.");
    expect(result).toHaveTextContent("Inbound › Qualificação");
    expect(result).toHaveTextContent("utm");

    await userEvent.click(
      within(result).getByRole("button", { name: "Fechar o resultado" }),
    );
    expect(
      document.querySelector('[data-cy="pipeline-webhook-test-result"]'),
    ).toBeNull();
  });

  it("says why a simulated submission would be refused", async () => {
    pipeline.testWebhook.mockResolvedValue({
      contact: { name: null, phone: null, email: null },
      existingContactName: null,
      deal: null,
      ignoredKeys: [],
      error: "PIPELINE_WEBHOOK_PAUSED",
    });
    await openSite();
    await userEvent.click(screen.getByRole("button", { name: "Enviar teste" }));
    const result = await findCy("pipeline-webhook-test-result");
    expect(result).toHaveTextContent("Esse envio seria recusado");
    expect(result).toHaveTextContent(
      "O webhook está pausado: ative-o para receber envios.",
    );
  });
});
