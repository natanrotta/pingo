import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PipelineDetail } from "@/modules/pipeline/domain/entities/Pipeline";
import { makeContact, makeCustomTemplate } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  pipeline: {
    createDeal: vi.fn(),
    listLostReasons: vi.fn(),
    createLostReason: vi.fn(),
  },
  contacts: { list: vi.fn(), create: vi.fn() },
  tags: { page: vi.fn(), create: vi.fn() },
  customFields: { listTemplates: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

vi.mock("@/modules/auth/presentation/context/useAuth", () => ({
  useAuth: () => ({
    user: { active: { role: "MEMBER", features: ["PIPELINE"] } },
  }),
}));

const { DealCreateModal } = await import("./DealCreateModal");
const { pipeline, contacts } = repositories;

const detail: PipelineDetail = {
  pipeline: {
    id: "p1",
    groupId: "g1",
    name: "Inbound",
    position: 0,
    stalledDays: null,
  },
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
      name: "Proposta",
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

const ana = makeContact();

beforeEach(() => {
  vi.resetAllMocks();
  contacts.list.mockResolvedValue({
    contacts: [ana],
    nextCursor: null,
    total: 1,
  });
  pipeline.createDeal.mockResolvedValue({});
  repositories.customFields.listTemplates.mockResolvedValue([]);
  pipeline.listLostReasons.mockResolvedValue({
    reasons: [{ id: "r1", label: "Preço" }],
    nextCursor: null,
  });
  pipeline.createLostReason.mockResolvedValue({
    id: "r2",
    label: "Sem retorno",
  });
});

describe("DealCreateModal", () => {
  it("creates and selects a contact without submitting the deal", async () => {
    contacts.list.mockResolvedValue({
      contacts: [],
      nextCursor: null,
      total: 0,
    });
    contacts.create.mockResolvedValue(ana);
    renderWithProviders(
      <DealCreateModal isOpen onClose={vi.fn()} detail={detail} tags={[]} />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Novo negócio" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Contato" }),
    );
    await userEvent.type(
      await within(dialog).findByRole("textbox", { name: /Buscar nome/ }),
      "Ana Souza",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Criar contato" }),
    );
    const modal = within(
      await screen.findByRole("dialog", { name: "Novo contato" }),
    );
    expect(modal.getByDisplayValue("Ana Souza")).toBeInTheDocument();
    await userEvent.type(
      modal.getByRole("textbox", { name: /E-mail/ }),
      "ana@example.com",
    );
    await userEvent.click(modal.getByRole("button", { name: "Criar contato" }));
    expect(await within(dialog).findByText("Ana Souza")).toBeInTheDocument();
    expect(pipeline.createDeal).not.toHaveBeenCalled();
  });

  it("asks for a contact before anything is sent", async () => {
    renderWithProviders(
      <DealCreateModal isOpen onClose={vi.fn()} detail={detail} tags={[]} />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Novo negócio" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Criar negócio" }),
    );
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Escolha um contato.",
    );
    expect(pipeline.createDeal).not.toHaveBeenCalled();
  });

  it("creates a deal with the templates of new deals, once what is required is filled", async () => {
    repositories.customFields.listTemplates.mockResolvedValue([
      makeCustomTemplate({
        id: "auto",
        appliesToDeals: true,
        fields: [{ id: "due", label: "Prazo", type: "DATE", isRequired: true }],
      }),
    ]);
    renderWithProviders(
      <DealCreateModal isOpen onClose={vi.fn()} detail={detail} tags={[]} />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Novo negócio" });
    const submit = within(dialog).getByRole("button", {
      name: "Criar negócio",
    });
    const due = await within(dialog).findByLabelText(/^Prazo/);
    await userEvent.click(submit);
    expect(within(dialog).getByText("Campo obrigatório")).toBeInTheDocument();
    expect(within(dialog).getByText("Escolha um contato.")).toBeInTheDocument();

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Contato" }),
    );
    await userEvent.click(
      await within(dialog).findByRole("option", { name: /Ana Souza/ }),
    );
    await userEvent.type(due, "2026-12-31");
    await userEvent.click(submit);
    await waitFor(() =>
      expect(pipeline.createDeal).toHaveBeenCalledWith(
        "p1",
        expect.objectContaining({
          customFields: {
            templateIds: ["auto"],
            values: { due: "2026-12-31" },
          },
        }),
      ),
    );
  });

  it("adds a contact lost in the stage of the column, with a reason of the account", async () => {
    const onClose = vi.fn();
    renderWithProviders(
      <DealCreateModal
        isOpen
        onClose={onClose}
        detail={detail}
        initialStageId="s1"
        tags={[]}
      />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Novo negócio" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Contato" }),
    );
    await userEvent.click(
      await within(dialog).findByRole("option", { name: /Ana Souza/ }),
    );
    expect(contacts.list).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 20 }),
      expect.anything(),
    );
    expect(
      within(dialog).getByRole("button", { name: "Contato" }),
    ).toHaveTextContent("Ana Souza");
    expect(
      within(dialog).queryByRole("option", { name: /Concluído/ }),
    ).not.toBeInTheDocument();

    await userEvent.click(
      within(dialog).getByRole("radio", { name: "Perdido" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Motivo da perda" }),
    );
    await userEvent.click(
      await within(dialog).findByRole("option", { name: "Preço" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Criar negócio" }),
    );

    await waitFor(() =>
      expect(pipeline.createDeal).toHaveBeenCalledWith("p1", {
        contactId: "c1",
        stageId: "s1",
        status: "LOST",
        lostReasonId: "r1",
        tagIds: [],
      }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("makes a new reason from the search typed and picks it", async () => {
    renderWithProviders(
      <DealCreateModal
        isOpen
        onClose={vi.fn()}
        detail={detail}
        initialStageId="s1"
        tags={[]}
      />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Novo negócio" });
    await userEvent.click(
      within(dialog).getByRole("radio", { name: "Perdido" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Motivo da perda" }),
    );
    await userEvent.type(
      await within(dialog).findByRole("textbox", { name: "Buscar motivo" }),
      "Sem retorno",
    );
    await userEvent.click(
      await within(dialog).findByRole("button", {
        name: /Criar “Sem retorno”/,
      }),
    );
    await waitFor(() =>
      expect(pipeline.createLostReason).toHaveBeenCalledWith("Sem retorno"),
    );
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: "Motivo da perda" }),
      ).toHaveTextContent("Sem retorno"),
    );
  });

  it("sends the value typed without a description field", async () => {
    renderWithProviders(
      <DealCreateModal
        isOpen
        onClose={vi.fn()}
        detail={detail}
        initialStageId="s1"
        tags={[]}
      />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Novo negócio" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Contato" }),
    );
    await userEvent.click(
      await within(dialog).findByRole("option", { name: /Ana Souza/ }),
    );
    const value = within(dialog).getByRole("textbox", { name: "Valor" });
    await userEvent.type(value, "150000");
    expect(value).toHaveValue("1.500,00");
    expect(
      within(dialog).queryByRole("textbox", { name: "Descrição" }),
    ).toBeNull();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Criar negócio" }),
    );

    await waitFor(() =>
      expect(pipeline.createDeal).toHaveBeenCalledWith(
        "p1",
        expect.objectContaining({
          valueCents: 150000,
        }),
      ),
    );
  });
});
