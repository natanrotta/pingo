import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router-dom";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { makeCustomTemplate } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const toaster = vi.hoisted(() => ({ create: vi.fn(), isVisible: vi.fn() }));
vi.mock("@/components/ui/toaster", () => ({ toaster }));
const customFields = vi.hoisted(() => ({
  listTemplates: vi.fn(),
  getTemplate: vi.fn(),
  createTemplate: vi.fn(),
  updateTemplate: vi.fn(),
}));
vi.mock("@/core/di/repositories", () => ({ repositories: { customFields } }));
const seat = vi.hoisted(() => ({
  active: { role: "ADMIN", features: ["CONTACTS"] },
}));
vi.mock("@/modules/auth/presentation/context/useAuth", () => ({
  useAuth: () => ({ user: { active: seat.active } }),
}));

const { CustomFieldTemplatePage } = await import("./CustomFieldTemplatePage");

const template = makeCustomTemplate({
  id: "t1",
  name: "Dados pessoais",
  fields: [
    { id: "f1", label: "CPF" },
    { id: "f2", label: "Nascimento", type: "DATE" },
    { id: "f3", label: "RG" },
  ],
});
const detail = {
  ...template,
  fields: template.fields.map((field, index) => ({
    ...field,
    answerCount: index === 0 ? 2 : 0,
  })),
  contactCount: 2,
  dealCount: 1,
};

function Path() {
  const { pathname, search } = useLocation();
  return (
    <output data-testid="path">
      {pathname}
      {search}
    </output>
  );
}
const open = (id: string) =>
  renderWithProviders(
    <>
      <Routes>
        <Route
          path={ROUTE_PATHS.customFieldTemplate}
          element={<CustomFieldTemplatePage />}
        />
        <Route path="*" element={null} />
      </Routes>
      <Path />
    </>,
    { initialEntries: [`/settings/custom-fields/${id}`] },
  );
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const dialog = async (name: string) =>
  within(await screen.findByRole("dialog", { name }));
const act = async (field: string, item: string) => {
  await userEvent.click(button(`Ações de ${field}`));
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
};
const labels = () =>
  screen
    .getAllByRole("listitem")
    .map((item) => within(item).getAllByRole("button")[0]?.textContent);

beforeEach(() => {
  vi.resetAllMocks();
  seat.active = { role: "ADMIN", features: ["CONTACTS"] };
  customFields.listTemplates.mockResolvedValue([template]);
  customFields.getTemplate.mockResolvedValue(detail);
  customFields.createTemplate.mockResolvedValue(detail);
  customFields.updateTemplate.mockResolvedValue({
    ...detail,
    updatedAt: "2027-02-01T00:00:00.000Z",
  });
});

describe("CustomFieldTemplatePage", () => {
  it("opens a new template with no prefilled fields or automatic links", async () => {
    open("new");
    expect(await screen.findByLabelText(/^Nome do modelo/)).toHaveValue("");
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(screen.getByLabelText("Em novos contatos")).not.toBeChecked();
    expect(screen.getByLabelText("Em novos negócios")).not.toBeChecked();
    expect(button("Salvar")).toBeDisabled();
  });

  it("opens the chosen field type directly from an empty draft", async () => {
    open("new");
    await userEvent.click(
      await screen.findByRole("button", { name: /^Data / }),
    );
    const modal = await dialog("Adicionar campo");
    expect(modal.getByRole("radio", { name: "Data" })).toBeChecked();
    await userEvent.type(modal.getByLabelText("Nome do campo"), "Nascimento");
    await userEvent.click(modal.getByRole("button", { name: "Adicionar" }));
    await waitFor(() => expect(labels()).toEqual(["Nascimento"]));
  });

  it("creates a template with a select field and returns to the list", async () => {
    open("new");
    await userEvent.type(await screen.findByLabelText(/^Nome do modelo/), "E");
    await userEvent.click(button("Salvar"));
    expect(
      screen.getByText("Adicione pelo menos um campo"),
    ).toBeInTheDocument();
    expect(customFields.createTemplate).not.toHaveBeenCalled();

    await userEvent.click(button("Adicionar campo"));
    const modal = await dialog("Adicionar campo");
    const add = modal.getByRole("button", { name: "Adicionar" });
    expect(add).toBeDisabled();
    expect(
      modal.getByText("60 campos restantes neste modelo"),
    ).toBeInTheDocument();
    await userEvent.type(modal.getByLabelText("Nome do campo"), "Porte");
    await userEvent.click(modal.getByRole("radio", { name: /^Seleção/ }));
    await userEvent.click(add);
    expect(
      await modal.findByText("Adicione pelo menos uma opção"),
    ).toBeInTheDocument();
    await userEvent.type(modal.getByLabelText("Nova opção"), "Pequeno{Enter}");
    await userEvent.click(modal.getByLabelText("Campo obrigatório"));
    await userEvent.click(add);
    await waitFor(() => expect(labels()).toEqual(["Porte"]));

    await userEvent.click(screen.getByLabelText("Em novos negócios"));
    await userEvent.click(button("Salvar"));
    await waitFor(() =>
      expect(customFields.createTemplate).toHaveBeenCalledWith({
        name: "E",
        description: null,
        appliesToContacts: false,
        appliesToDeals: true,
        fields: [
          {
            label: "Porte",
            type: "OPTION",
            options: [{ id: expect.any(String), label: "Pequeno" }],
            isRequired: true,
            defaultValue: null,
          },
        ],
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("path")).toHaveTextContent(
        "/settings?tab=custom-fields",
      ),
    );
    expect(toaster.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: "success", title: "Modelo criado" }),
    );
    expect(customFields.getTemplate).not.toHaveBeenCalled();
  });

  it("updates the version it read and returns to the list", async () => {
    open("t1");
    const name = await screen.findByLabelText(/^Nome do modelo/);
    expect(button("Salvar")).toBeDisabled();
    await userEvent.type(name, " 2");
    expect(screen.getByText("Não salvo")).toBeInTheDocument();
    await userEvent.click(button("Salvar"));
    await waitFor(() =>
      expect(customFields.updateTemplate).toHaveBeenCalledWith(
        "t1",
        expect.objectContaining({
          name: "Dados pessoais 2",
          updatedAt: template.updatedAt,
          fields: [
            expect.objectContaining({ id: "f1" }),
            expect.objectContaining({ id: "f2" }),
            expect.objectContaining({ id: "f3" }),
          ],
        }),
      ),
    );
    await waitFor(() =>
      expect(screen.getByTestId("path")).toHaveTextContent(
        "/settings?tab=custom-fields",
      ),
    );
    expect(toaster.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: "success", title: "Modelo salvo" }),
    );
  });

  it("keeps the draft open if saving fails", async () => {
    customFields.updateTemplate.mockRejectedValueOnce(new Error("offline"));
    open("t1");
    await userEvent.type(await screen.findByLabelText(/^Nome do modelo/), " 2");
    await userEvent.click(button("Salvar"));
    await waitFor(() =>
      expect(toaster.create).toHaveBeenCalledWith(
        expect.objectContaining({ type: "error" }),
      ),
    );
    expect(screen.getByLabelText(/^Nome do modelo/)).toHaveValue(
      "Dados pessoais 2",
    );
    expect(screen.getByTestId("path")).toHaveTextContent(
      "/settings/custom-fields/t1",
    );
  });

  it("changes nothing while it is being saved", async () => {
    customFields.updateTemplate.mockReturnValue(new Promise(() => {}));
    open("t1");
    await userEvent.type(await screen.findByLabelText(/^Nome do modelo/), " 2");
    const body = document.querySelector("[data-cy=custom-template-editor]");
    expect(body).not.toHaveAttribute("inert");
    await userEvent.click(button("Salvar"));
    expect(await screen.findByText("Salvando")).toBeInTheDocument();
    expect(body).toHaveAttribute("inert");
  });

  it("keeps an option typed and not added", async () => {
    open("t1");
    await userEvent.click(
      await screen.findByRole("button", { name: "Adicionar campo" }),
    );
    const modal = await dialog("Adicionar campo");
    await userEvent.type(modal.getByLabelText("Nome do campo"), "Porte");
    await userEvent.click(modal.getByRole("radio", { name: /^Seleção/ }));
    await userEvent.type(modal.getByLabelText("Nova opção"), "Pequeno{Enter}");
    await userEvent.type(modal.getByLabelText("Nova opção"), "Grande");
    await userEvent.click(modal.getByRole("button", { name: "Adicionar" }));
    expect(
      await screen.findByText(/Seleção · Pequeno, Grande/),
    ).toBeInTheDocument();
  });

  it("locks the type of a field with answers", async () => {
    open("t1");
    await userEvent.click(await screen.findByRole("button", { name: "CPF" }));
    const modal = await dialog("Editar campo");
    expect(modal.getByText(/2 registros já responderam/)).toBeInTheDocument();
    expect(modal.getByRole("radio", { name: /^Data/ })).toBeDisabled();
    await userEvent.type(modal.getByLabelText("Nome do campo"), " do titular");
    await userEvent.click(modal.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(labels()).toEqual(["CPF do titular", "Nascimento", "RG"]),
    );
  });

  it("filters by type, moves and takes out fields", async () => {
    open("t1");
    await userEvent.click(
      await screen.findByRole("button", { name: "Tipo: Todos" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitemradio", { name: "Data" }),
    );
    expect(labels()).toEqual(["Nascimento"]);
    await userEvent.click(button("Tipo: Data"));
    await userEvent.click(
      await screen.findByRole("menuitemradio", { name: "Todos" }),
    );

    await act("RG", "Mover para cima");
    await waitFor(() => expect(labels()).toEqual(["CPF", "RG", "Nascimento"]));
    await act("RG", "Excluir");
    await waitFor(() => expect(labels()).toEqual(["CPF", "Nascimento"]));

    // One with answers asks first.
    await act("CPF", "Excluir");
    expect(
      await screen.findByText(/2 registros têm respostas neste campo/),
    ).toBeInTheDocument();
    await userEvent.click(button("Excluir"));
    await waitFor(() => expect(labels()).toEqual(["Nascimento"]));
  });

  it("previews what is not saved yet, to try", async () => {
    open("t1");
    await userEvent.type(
      await screen.findByLabelText(/^Nome do modelo/),
      " novo",
    );
    await userEvent.click(button("Pré-visualizar"));
    const modal = await dialog("Pré-visualização do modelo");
    expect(modal.getByText("Dados pessoais novo")).toBeInTheDocument();
    await userEvent.type(modal.getByLabelText("CPF"), "123");
    expect(modal.getByLabelText("CPF")).toHaveValue("123");
    expect(customFields.updateTemplate).not.toHaveBeenCalled();
  });

  it("does not turn on what every new record has no slot for", async () => {
    customFields.listTemplates.mockResolvedValue(
      ["a", "b", "c", "d", "e"].map((id) =>
        makeCustomTemplate({ id, appliesToContacts: true }),
      ),
    );
    open("t1");
    await waitFor(() =>
      expect(screen.getByLabelText("Em novos contatos")).toBeDisabled(),
    );
    expect(screen.getByLabelText("Em novos negócios")).toBeEnabled();
  });

  it("is only for an admin with contacts or deals", async () => {
    seat.active = { role: "MEMBER", features: ["CONTACTS"] };
    open("t1");
    await waitFor(() =>
      expect(screen.getByTestId("path")).toHaveTextContent(/^\/settings$/),
    );
    expect(customFields.getTemplate).not.toHaveBeenCalled();
  });

  it("offers to read again a template that failed", async () => {
    customFields.getTemplate.mockRejectedValueOnce(new Error("offline"));
    open("t1");
    await userEvent.click(
      await screen.findByRole("button", { name: "Tentar de novo" }),
    );
    expect(await screen.findByLabelText(/^Nome do modelo/)).toHaveValue(
      "Dados pessoais",
    );
  });
});
