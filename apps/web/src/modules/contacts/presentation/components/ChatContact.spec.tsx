import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient } from "@tanstack/react-query";
import { AppError } from "@/core/errors/AppError";
import { makeContact, makeTag } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  contacts: {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    bulk: vi.fn(),
  },
  tags: { list: vi.fn() },
  pipeline: { listContactDeals: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { ChatContact } = await import("./ChatContact");
const { contacts, tags, pipeline } = repositories;

const VIP = makeTag({ id: "t1", label: "VIP" });

beforeEach(() => {
  vi.resetAllMocks();
  tags.list.mockResolvedValue([VIP]);
  pipeline.listContactDeals.mockResolvedValue({ deals: [], nextCursor: null });
});

const open = (contactId: string | null) =>
  renderWithProviders(
    <ChatContact
      contactId={contactId}
      isOpen
      onClose={vi.fn()}
      conversationLabel="Conversa"
      conversation={<p>Canal e janela</p>}
    />,
  );

describe("ChatContact", () => {
  it("shows the contact, its deals and the conversation, as tabs", async () => {
    contacts.get.mockResolvedValue(makeContact({ name: "Ana Souza" }));
    open("c1");

    expect(await screen.findByLabelText(/^Nome/)).toHaveValue("Ana Souza");
    const dialog = screen.getByRole("dialog", { name: "Contato do chat" });
    expect(contacts.get).toHaveBeenCalledWith("c1", expect.anything());
    await userEvent.click(
      within(dialog).getByRole("tab", { name: "Conversa" }),
    );
    expect(screen.getByText("Canal e janela")).toBeInTheDocument();
    expect(
      within(dialog).getByRole("tab", { name: "Negócios" }),
    ).toBeInTheDocument();
  });

  it("saves a change of the contact", async () => {
    contacts.get.mockResolvedValue(makeContact({ name: "Ana Souza" }));
    contacts.update.mockResolvedValue(makeContact({ name: "Ana Paula" }));
    open("c1");

    const name = await screen.findByLabelText(/^Nome/);
    await userEvent.clear(name);
    await userEvent.type(name, "Ana Paula");
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() =>
      expect(contacts.update).toHaveBeenCalledWith(
        "c1",
        expect.objectContaining({ name: "Ana Paula" }),
      ),
    );
  });

  it("shows only the conversation for a chat with no contact", async () => {
    open(null);
    expect(
      await screen.findByRole("dialog", { name: "Contato do chat" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Canal e janela")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(contacts.get).not.toHaveBeenCalled();
  });

  it("shows only the conversation for a deleted contact, and does not ask again", async () => {
    contacts.get.mockRejectedValue(
      new AppError("Contact not found", "NOT_FOUND", 404),
    );
    renderWithProviders(
      <ChatContact
        contactId="c1"
        isOpen
        onClose={vi.fn()}
        conversationLabel="Conversa"
        conversation={<p>Canal e janela</p>}
      />,
      {
        // Retries on: the hook decides that a 404 is final.
        queryClient: new QueryClient({
          defaultOptions: { queries: { retry: 3, retryDelay: 0 } },
        }),
      },
    );
    await waitFor(() => expect(contacts.get).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(contacts.get).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Canal e janela")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
