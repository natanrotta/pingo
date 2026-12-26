import type { AccountSeatDTO } from "@pingo/shared-types";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/render";
import { TeamPanel } from "./TeamPanel";

const team = vi.hoisted(() => ({
  list: vi.fn(),
  invite: vi.fn(),
  change: vi.fn(),
}));
vi.mock("@/core/di/repositories", () => ({ repositories: { team } }));
const account: AccountSeatDTO = {
  id: "a",
  name: "Test",
  owner: true,
  role: "ADMIN",
  features: ["CONTACTS", "CONTACT_IMPORTS"],
};
team.list.mockResolvedValue({
  next: null,
  members: [
    {
      id: "seat",
      is_owner: false,
      user: { name: "Bia", email: "bia@example.com" },
      role: "USER",
      features: [],
    },
    {
      id: "owner",
      is_owner: true,
      user: { name: "Ana", email: "ana@example.com" },
      role: "ADMIN",
      features: [],
    },
  ],
  invitations: [
    { id: "i", email: "pending@example.com", role: "USER", features: [] },
  ],
});

it("lists people and sends only enabled grants from the invite dialog", async () => {
  const user = userEvent.setup();
  renderWithProviders(<TeamPanel account={account} />);
  const table = await screen.findByRole("table");
  expect(table).toHaveTextContent("Ana");
  expect(table).toHaveTextContent("pending@example.com");
  expect(screen.queryByRole("textbox")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Convidar" }));
  const modal = within(await screen.findByRole("dialog"));
  await user.type(modal.getByRole("textbox"), "new@example.com");
  expect(modal.queryByText("Instagram")).toBeNull();
  const contacts = modal.getByLabelText("Contatos");
  const imports = modal.getByLabelText("Importação de contatos");
  expect(imports).toBeDisabled();
  await user.click(contacts);
  await user.click(imports);
  expect(imports).toBeChecked();
  await user.click(contacts);
  expect(imports).not.toBeChecked();
  await user.click(contacts);
  await user.click(modal.getByRole("button", { name: "Enviar convite" }));
  await waitFor(() =>
    expect(team.invite).toHaveBeenCalledWith({
      email: "new@example.com",
      role: "USER",
      features: ["CONTACTS"],
    }),
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("keeps the administrator toggle exclusive to the owner", async () => {
  renderWithProviders(<TeamPanel account={{ ...account, owner: false }} />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Convidar" }),
  );
  expect(
    within(await screen.findByRole("dialog")).queryByLabelText("Administrador"),
  ).toBeNull();
});

it("requires confirmation for membership changes and keeps the selected member", async () => {
  const user = userEvent.setup();
  renderWithProviders(<TeamPanel account={account} />);
  const trigger = await screen.findByRole("button", {
    name: "Ações · bia@example.com",
  });
  expect(screen.queryByRole("button", { name: /ana@example.com/ })).toBeNull();
  await user.click(trigger);
  await user.click(
    await screen.findByRole("menuitem", { name: "Transferir propriedade" }),
  );
  const decision = await screen.findByRole("alertdialog");
  expect(decision).toHaveTextContent("bia@example.com");
  await user.click(within(decision).getByRole("button", { name: "Cancelar" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(team.change).not.toHaveBeenCalled();
  await user.click(trigger);
  await user.click(await screen.findByRole("menuitem", { name: "Remover" }));
  expect(team.change).not.toHaveBeenCalled();
  await user.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", {
      name: "Remover",
    }),
  );
  await waitFor(() =>
    expect(team.change).toHaveBeenCalledWith({ id: "seat", action: "REMOVE" }),
  );
  expect(team.change).toHaveBeenCalledTimes(1);
});
