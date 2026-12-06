import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { TagWithCount } from "@/modules/contacts/domain/entities/Contact";
import { makeTag } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  tags: { list: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { TagSelect } = await import("./TagSelect");
const { tags: tagsRepository } = repositories;

const VIP = makeTag({ id: "t1", label: "VIP", color: "pink" });
const LEADS = makeTag({ id: "t2", label: "Leads", color: "blue" });

function Harness({
  tags,
  initial,
  onChange,
}: {
  tags: TagWithCount[];
  initial: string[];
  onChange: (ids: string[]) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <TagSelect
      tags={tags}
      value={value}
      onChange={(ids) => {
        setValue(ids);
        onChange(ids);
      }}
    />
  );
}

const render = (initial: string[] = [], tags = [VIP, LEADS]) => {
  const onChange = vi.fn();
  renderWithProviders(
    <Harness tags={tags} initial={initial} onChange={onChange} />,
  );
  return { onChange };
};

const open = () =>
  userEvent.click(screen.getByRole("button", { name: "Etiquetas" }));

beforeEach(() => {
  vi.resetAllMocks();
  tagsRepository.create.mockResolvedValue(
    makeTag({ id: "t9", label: "Urgente", color: "red" }),
  );
});

describe("TagSelect", () => {
  it("invites to pick when nothing is chosen", () => {
    render();
    expect(
      screen.getByText("Selecione etiquetas para o contato"),
    ).toBeInTheDocument();
  });

  it("checks and unchecks tags in the list, shown as chips", async () => {
    const { onChange } = render(["t1"]);
    expect(
      screen.getByRole("button", { name: "Remover a etiqueta VIP" }),
    ).toBeInTheDocument();

    await open();
    const list = await screen.findByRole("listbox", { name: "Etiquetas" });
    expect(within(list).getByRole("option", { name: "VIP" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.click(within(list).getByRole("option", { name: "Leads" }));
    expect(onChange).toHaveBeenLastCalledWith(["t1", "t2"]);
    await userEvent.click(within(list).getByRole("option", { name: "VIP" }));
    expect(onChange).toHaveBeenLastCalledWith(["t2"]);
    expect(
      screen.getByRole("button", { name: "Remover a etiqueta Leads" }),
    ).toBeInTheDocument();
  });

  it("takes a chip off from its ×", async () => {
    const { onChange } = render(["t1", "t2"]);
    await userEvent.click(
      screen.getByRole("button", { name: "Remover a etiqueta VIP" }),
    );
    expect(onChange).toHaveBeenLastCalledWith(["t2"]);
  });

  it("finds a tag by name", async () => {
    render();
    await open();
    await userEvent.type(
      await screen.findByRole("textbox", { name: "Buscar etiqueta" }),
      "lea",
    );
    const list = screen.getByRole("listbox", { name: "Etiquetas" });
    expect(within(list).getAllByRole("option")).toHaveLength(1);
    expect(within(list).getByRole("option", { name: "Leads" })).toBeVisible();
  });

  it("creates a new tag and checks it", async () => {
    const { onChange } = render(["t1"]);
    await open();
    await userEvent.click(
      await screen.findByRole("button", { name: "Criar nova etiqueta" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Nova etiqueta" });
    await userEvent.type(within(dialog).getByLabelText("Nome"), "Urgente");
    await userEvent.click(within(dialog).getByRole("button", { name: "Criar" }));

    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(["t1", "t9"]));
  });

  it("offers to create what the search did not find, prefilled", async () => {
    render([], []);
    await open();
    expect(
      await screen.findByText("Nenhuma etiqueta ainda"),
    ).toBeInTheDocument();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Buscar etiqueta" }),
      "Urgente",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Criar “Urgente”" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Nova etiqueta" });
    expect(within(dialog).getByLabelText("Nome")).toHaveValue("Urgente");
  });

  it("does not offer a name that a tag already has", async () => {
    render();
    await open();
    await userEvent.type(
      await screen.findByRole("textbox", { name: "Buscar etiqueta" }),
      "vip",
    );
    expect(
      screen.getByRole("button", { name: "Criar nova etiqueta" }),
    ).toBeInTheDocument();
  });
});
