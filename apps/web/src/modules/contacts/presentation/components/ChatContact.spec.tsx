import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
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
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { ChatContact } = await import("./ChatContact");
const { contacts, tags } = repositories;

const VIP = makeTag({ id: "t1", label: "VIP" });
const LEADS = makeTag({ id: "t2", label: "Leads", color: "blue" });

beforeEach(() => {
  vi.resetAllMocks();
  tags.list.mockResolvedValue([VIP, LEADS]);
});

describe("ChatContact", () => {
  it("shows the contact's tags", async () => {
    contacts.get.mockResolvedValue(
      makeContact({ tags: [VIP, LEADS].map(({ contactCount: _, ...tag }) => tag) }),
    );
    renderWithProviders(<ChatContact contactId="c1" />);
    expect(await screen.findByText("VIP")).toBeInTheDocument();
    expect(screen.getByText("Leads")).toBeInTheDocument();
    expect(contacts.get).toHaveBeenCalledWith("c1", expect.anything());
  });

  it("opens the contact's drawer, and saving changes the contact", async () => {
    contacts.get.mockResolvedValue(makeContact({ name: "Ana Souza" }));
    contacts.update.mockResolvedValue(makeContact({ name: "Ana Paula" }));
    renderWithProviders(<ChatContact contactId="c1" />);

    await userEvent.click(
      await screen.findByRole("button", { name: "Ver o contato Ana Souza" }),
    );
    const name = await screen.findByLabelText("Nome");
    expect(name).toHaveValue("Ana Souza");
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

  it("shows nothing for a contact it cannot read", async () => {
    contacts.get.mockRejectedValue(new Error("gone"));
    renderWithProviders(<ChatContact contactId="c1" />);
    await waitFor(() => expect(contacts.get).toHaveBeenCalled());
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("says nothing of a deleted contact, and does not ask again", async () => {
    contacts.get.mockRejectedValue(
      new AppError("Contact not found", "NOT_FOUND", 404),
    );
    renderWithProviders(<ChatContact contactId="c1" />, {
      // Retries on: the hook decides that a 404 is final.
      queryClient: new QueryClient({
        defaultOptions: { queries: { retry: 3, retryDelay: 0 } },
      }),
    });
    await waitFor(() => expect(contacts.get).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(contacts.get).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
