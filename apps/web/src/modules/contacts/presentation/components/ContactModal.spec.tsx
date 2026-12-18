import { useState } from "react";
import { VirtuosoMockContext } from "react-virtuoso";
import { ContactsTable } from "./ContactsTable";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AppError } from "@/core/errors/AppError";
import type { Contact } from "@/modules/contacts/domain/entities/Contact";
import { makeContact, makeTag } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  contacts: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    bulk: vi.fn(),
  },
  tags: { list: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  pipeline: { listContactDeals: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { ContactModal } = await import("./ContactModal");
const { contacts } = repositories;

const VIP = makeTag({ id: "t1", label: "VIP" });
const LEADS = makeTag({ id: "t2", label: "Leads", color: "blue" });

const render = (
  contact: Contact | null = null,
  { tags = [VIP, LEADS], areTagsLoaded = true } = {},
) => {
  const onClose = vi.fn();
  renderWithProviders(
    <ContactModal
      isOpen
      onClose={onClose}
      contact={contact}
      tags={tags}
      areTagsLoaded={areTagsLoaded}
    />,
  );
  return { onClose };
};

const field = (name: string | RegExp) => screen.findByLabelText(name);
const createButton = () =>
  screen.getByRole("button", { name: "Criar contato" });

beforeEach(() => {
  vi.resetAllMocks();
  contacts.create.mockResolvedValue(makeContact());
  contacts.update.mockResolvedValue(makeContact());
  contacts.delete.mockResolvedValue(undefined);
});

describe("ContactModal", () => {
  it("opens as Novo contato with the name required", async () => {
    render();
    const dialog = await screen.findByRole("dialog", { name: "Novo contato" });
    expect(dialog).toHaveAccessibleDescription(
      "Um nome e pelo menos um e-mail ou telefone.",
    );
    expect(await field(/^Nome/)).toBeRequired();
    expect(
      within(dialog).queryByRole("button", { name: "Excluir" }),
    ).toBeNull();
  });

  it("needs a name and an e-mail or a phone", async () => {
    render();
    await screen.findByRole("dialog");
    await userEvent.click(createButton());

    expect(await screen.findByText("Informe o nome")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Precisa de pelo menos e-mail ou telefone",
    );
    expect(contacts.create).not.toHaveBeenCalled();
  });

  it("creates a contact with its masked phone, country and tags", async () => {
    const { onClose } = render();
    await userEvent.type(await field(/^Nome/), "Ana Souza");
    await userEvent.type(await field("Telefone"), "48991023381");
    expect(await field("Telefone")).toHaveValue("(48) 99102-3381");
    await userEvent.click(screen.getByRole("button", { name: "Etiquetas" }));
    await userEvent.click(await screen.findByRole("option", { name: "VIP" }));
    expect(
      screen.getByRole("button", { name: "Remover a etiqueta VIP" }),
    ).toBeInTheDocument();
    await userEvent.click(createButton());

    await waitFor(() =>
      expect(contacts.create).toHaveBeenCalledWith({
        name: "Ana Souza",
        phone: { number: "(48) 99102-3381", country: "BR" },
        tagIds: ["t1"],
      }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("creates a new tag without submitting the contact form", async () => {
    const NEW = makeTag({ id: "t9", label: "Novos", color: "pink" });
    repositories.tags.create.mockResolvedValue(NEW);
    render();
    await userEvent.type(await field(/^Nome/), "Ana Souza");
    await userEvent.type(await field("Telefone"), "48991023381");
    await userEvent.click(screen.getByRole("button", { name: "Etiquetas" }));
    await userEvent.type(
      await screen.findByPlaceholderText("Buscar etiqueta…"),
      "Novos",
    );
    await userEvent.click(await screen.findByText(/Criar “Novos”/));
    const tagModal = await screen.findByRole("dialog", {
      name: "Nova etiqueta",
    });
    await userEvent.click(
      within(tagModal).getByRole("button", { name: "Criar" }),
    );

    await waitFor(() => expect(repositories.tags.create).toHaveBeenCalled());
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Nova etiqueta" }),
      ).toBeNull(),
    );
    expect(screen.getByRole("dialog", { name: "Novo contato" })).toBeVisible();
    expect(contacts.create).not.toHaveBeenCalled();
  });

  it("reads the phone in the country chosen", async () => {
    render();
    await userEvent.type(await field(/^Nome/), "John");
    await userEvent.click(
      screen.getByRole("button", { name: "País do telefone: Brasil" }),
    );
    await userEvent.type(
      await screen.findByRole("textbox", { name: "Buscar país" }),
      "Estados Unidos",
    );
    await userEvent.click(
      await screen.findByRole("option", { name: /Estados Unidos/ }),
    );
    await userEvent.type(await field("Telefone"), "212 555 0123");
    await userEvent.click(createButton());

    await waitFor(() =>
      expect(contacts.create).toHaveBeenCalledWith({
        name: "John",
        phone: { number: "2125550123", country: "US" },
      }),
    );
  });

  it.each([
    ["CONTACT_EMAIL_TAKEN", "Outro contato já tem este e-mail"],
    ["CONTACT_INVALID_PHONE", "Telefone inválido para o país escolhido"],
    ["CONTACT_PHONE_TAKEN", "Outro contato já tem este telefone"],
  ])("says %s beside its field", async (code, text) => {
    contacts.create.mockRejectedValue(new AppError("Refused", code, 409));
    const { onClose } = render();
    await userEvent.type(await field(/^Nome/), "Ana");
    await userEvent.type(await field("E-mail"), "ana@exemplo.com");
    await userEvent.type(await field("Telefone"), "48991023381");
    await userEvent.click(createButton());

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("edits a saved contact, with its origin, saving only what changed", async () => {
    const contact = makeContact({ source: "MCP", tags: [VIP] });
    const { onClose } = render(contact);
    const dialog = await screen.findByRole("dialog", {
      name: "Editar contato",
    });
    const details = dialog.querySelector('[data-cy="contact-details"]');
    expect(details).toHaveTextContent("Origem: MCP");
    expect(details).not.toHaveTextContent("Instagram");
    expect(details).toHaveTextContent("Criado em");
    expect(details).toHaveTextContent("Atualizado em");
    expect(await field("Telefone")).toHaveValue("(48) 99102-3381");
    // Nothing changed yet.
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled();

    await userEvent.clear(await field("E-mail"));
    await userEvent.click(
      screen.getByRole("button", { name: "Remover a etiqueta VIP" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() =>
      expect(contacts.update).toHaveBeenCalledWith("c1", {
        email: null,
        tagIds: [],
      }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("shows the person's Instagram @, read only", async () => {
    render(makeContact({ instagramUsername: "ana.souza" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Editar contato",
    });
    expect(
      dialog.querySelector('[data-cy="contact-details"]'),
    ).toHaveTextContent("Instagram: @ana.souza");
  });

  it("drops a deleted tag even when no tag is left", async () => {
    render(makeContact({ tags: [VIP] }), { tags: [] });
    await userEvent.clear(await field(/^Nome/));
    await userEvent.type(await field(/^Nome/), "Bia");
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() =>
      expect(contacts.update).toHaveBeenCalledWith("c1", {
        name: "Bia",
        tagIds: [],
      }),
    );
  });

  it("keeps the tags of the contact while the tags are loading", async () => {
    render(makeContact({ tags: [VIP] }), { tags: [], areTagsLoaded: false });
    expect(
      await screen.findByRole("button", { name: "Salvar" }),
    ).toBeDisabled();
  });

  it("deletes a saved contact after the question", async () => {
    const { onClose } = render(makeContact());
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Excluir" }),
    );
    const question = await screen.findByRole("alertdialog", { hidden: true });
    expect(question).toHaveTextContent("Excluir Ana Souza?");
    expect(question).toHaveTextContent("Excluir é definitivo");
    await userEvent.click(
      within(question).getByRole("button", { name: "Excluir", hidden: true }),
    );

    await waitFor(() => expect(contacts.delete).toHaveBeenCalledWith("c1"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  describe("the deals tab", () => {
    const deal = {
      id: "d1",
      groupName: "Geral",
      pipelineId: "p1",
      pipelineName: "Inbound",
      stageId: "s1",
      stageName: "Qualificação",
      stageColor: "blue" as const,
      status: "OPEN" as const,
      stageEnteredAt: new Date(Date.now() - 26 * 3600_000).toISOString(),
      assignee: {
        type: "agent" as const,
        id: "a1",
        name: "SDR Bot",
        avatarRef: null,
      },
      createdAt: new Date().toISOString(),
    };

    it("is only on a saved contact", async () => {
      render();
      await screen.findByRole("dialog");
      expect(screen.queryByRole("tab", { name: "Negócios" })).toBeNull();
    });

    it("lists the contact's deals, each one a link to its board with it open", async () => {
      repositories.pipeline.listContactDeals.mockResolvedValue({
        deals: [deal],
        nextCursor: null,
      });
      render(makeContact({ id: "c1" }));
      await userEvent.click(
        await screen.findByRole("tab", { name: "Negócios" }),
      );
      const link = await screen.findByRole("link", { name: /Qualificação/ });
      expect(link).toHaveAttribute("href", "/pipeline/p1?deal=d1");
      expect(link).toHaveTextContent(
        "Geral › Inbound · há 1d nesta etapa · SDR Bot",
      );
      expect(link).toHaveTextContent("Em aberto");
      expect(repositories.pipeline.listContactDeals).toHaveBeenCalledWith(
        "c1",
        expect.anything(),
      );
    });

    it("says when the contact has none", async () => {
      repositories.pipeline.listContactDeals.mockResolvedValue({
        deals: [],
        nextCursor: null,
      });
      render(makeContact({ id: "c1" }));
      await userEvent.click(
        await screen.findByRole("tab", { name: "Negócios" }),
      );
      expect(await screen.findByText("Nenhum negócio ainda")).toBeVisible();
    });
  });
});

it("retains bulk selection and keyboard focus when returning to a windowed contact", async () => {
  const rows = Array.from({ length: 10_000 }, (_, n) =>
    makeContact({ id: String(n), name: "Pessoa " + n }),
  );
  function List() {
    const [selected, setSelected] = useState(new Set<string>());
    const [current, setCurrent] = useState<Contact | null>(null);
    const [open, setOpen] = useState(false);
    return (
      <>
        <VirtuosoMockContext.Provider
          value={{ viewportHeight: 400, itemHeight: 56 }}
        >
          <ContactsTable
            contacts={rows}
            selectedIds={selected}
            onToggleAll={() => setSelected(new Set(rows.map((row) => row.id)))}
            onToggle={vi.fn()}
            onOpen={(row) => {
              setCurrent(row);
              setOpen(true);
            }}
            onDelete={vi.fn()}
            hasMore={false}
            loadFailed={false}
            isLoadingMore={false}
            onLoadMore={vi.fn()}
          />
        </VirtuosoMockContext.Provider>
        <ContactModal
          key={current?.id}
          isOpen={open}
          contact={current}
          onClose={() => setOpen(false)}
          tags={[]}
          areTagsLoaded
        />
      </>
    );
  }
  renderWithProviders(<List />);
  const table = screen.getByRole("table");
  const row = await within(table).findByRole("row", { name: /Pessoa 0/ });
  expect(within(table).getAllByRole("row").length).toBeLessThan(50);
  const selectAll = within(table).getAllByRole("checkbox")[0]!;
  selectAll.focus();
  await userEvent.keyboard(" ");
  expect(within(row).getByRole("checkbox")).toBeChecked();
  row.focus();
  await userEvent.keyboard("{Enter}");
  expect(await field(/^Nome/)).toHaveValue("Pessoa 0");
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(row).toHaveFocus());
  expect(within(row).getByRole("checkbox")).toBeChecked();
});
