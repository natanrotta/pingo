import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router-dom";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { AppError } from "@/core/errors/AppError";
import { makeCustomTemplate } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const toaster = vi.hoisted(() => ({ create: vi.fn(), isVisible: vi.fn() }));
vi.mock("@/components/ui/toaster", () => ({ toaster }));
const customFields = vi.hoisted(() => ({
  listTemplates: vi.fn(),
  getTemplate: vi.fn(),
  createTemplate: vi.fn(),
  updateTemplate: vi.fn(),
  applyTemplate: vi.fn(),
  archiveTemplate: vi.fn(),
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
  outdatedCount: 0,
  unlinkedCount: 0,
  rollout: null as null | "RUNNING" | "FAILED",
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
/** Answers where the changes go, "só nos próximos" unless said. */
const saveTo = async (scope?: string) => {
  await userEvent.click(button("Salvar"));
  const modal = await dialog("Onde aplicar as mudanças?");
  if (scope)
    await userEvent.click(
      modal.getByRole("radio", { name: new RegExp(scope) }),
    );
  await userEvent.click(modal.getByRole("button", { name: "Salvar" }));
};
const labels = () =>
  screen
    .getAllByRole("listitem")
    .map((item) => within(item).getAllByRole("button")[0]?.textContent);

beforeEach(() => {
  vi.resetAllMocks();
  seat.active = { role: "MEMBER", features: ["CONTACTS"] };
  customFields.listTemplates.mockResolvedValue([template]);
  customFields.getTemplate.mockResolvedValue(detail);
  customFields.createTemplate.mockResolvedValue(detail);
  customFields.updateTemplate.mockResolvedValue({
    ...detail,
    updatedAt: "2027-02-01T00:00:00.000Z",
  });
});

describe("CustomFieldTemplatePage", () => {
  it("autosaves once and keeps edits made while the template is being created", async () => {
    let finish!: (value: typeof detail) => void;
    customFields.createTemplate.mockReturnValueOnce(
      new Promise<typeof detail>((resolve) => {
        finish = resolve;
      }),
    );
    open("new");
    const name = await screen.findByLabelText(/^Nome do modelo/);
    await userEvent.type(name, "Ficha");
    await userEvent.click(button(/^Texto Uma linha/));
    const modal = await dialog("Adicionar campo");
    await userEvent.type(modal.getByLabelText("Nome do campo"), "CPF");
    await userEvent.click(modal.getByRole("button", { name: "Adicionar" }));
    await waitFor(
      () => expect(customFields.createTemplate).toHaveBeenCalledTimes(1),
      { timeout: 2500 },
    );
    await userEvent.type(name, " nova");
    finish({ ...detail, name: "Ficha", fields: detail.fields.slice(0, 1) });
    await waitFor(() =>
      expect(screen.getByTestId("path")).toHaveTextContent(
        "/settings/custom-fields/t1",
      ),
    );
    expect(screen.getByLabelText(/^Nome do modelo/)).toHaveValue("Ficha nova");
    await waitFor(
      () =>
        expect(customFields.updateTemplate).toHaveBeenCalledWith(
          "t1",
          expect.objectContaining({
            name: "Ficha nova",
            updatedAt: detail.updatedAt,
            applyToLinked: false,
            fields: [expect.objectContaining({ id: "f1" })],
          }),
        ),
      { timeout: 2500 },
    );
    expect(await screen.findByText(/^Salvo( automaticamente)?$/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Concluir" })).toBeNull();
    await userEvent.click(
      screen.getByRole("link", { name: "Voltar aos modelos" }),
    );
    expect(screen.getByTestId("path")).toHaveTextContent(
      "/settings?tab=custom-fields",
    );
    expect(customFields.createTemplate).toHaveBeenCalledTimes(1);
  }, 10000);

  it("flushes edits on back and waits for the latest write before leaving", async () => {
    let finish!: (value: typeof detail) => void;
    customFields.updateTemplate.mockReturnValueOnce(
      new Promise<typeof detail>((resolve) => {
        finish = resolve;
      }),
    );
    open("t1");
    const name = await screen.findByLabelText(/^Nome do modelo/);
    await userEvent.type(name, " 2");
    await waitFor(
      () => expect(customFields.updateTemplate).toHaveBeenCalledTimes(1),
      { timeout: 2500 },
    );
    await userEvent.type(name, "3");
    await userEvent.click(
      screen.getByRole("link", { name: "Voltar aos modelos" }),
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByTestId("path")).toHaveTextContent(
      "/settings/custom-fields/t1",
    );
    const updatedAt = "2027-02-02T00:00:00.000Z";
    finish({ ...detail, updatedAt, name: "Dados pessoais 2" });
    await waitFor(() =>
      expect(screen.getByTestId("path")).toHaveTextContent(
        "/settings?tab=custom-fields",
      ),
    );
    expect(customFields.updateTemplate).toHaveBeenCalledTimes(2);
    expect(customFields.updateTemplate).toHaveBeenLastCalledWith(
      "t1",
      expect.objectContaining({
        name: "Dados pessoais 23",
        updatedAt,
        applyToLinked: false,
      }),
    );
  });

  it("keeps a failed exit save available to retry without discarding", async () => {
    customFields.updateTemplate.mockRejectedValueOnce(new Error("offline"));
    open("t1");
    const name = await screen.findByLabelText(/^Nome do modelo/);
    await userEvent.type(name, " novo");
    const back = screen.getByRole("link", { name: "Voltar aos modelos" });
    await userEvent.click(back);
    expect(await screen.findByText("Falha ao salvar")).toBeVisible();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(name).toHaveValue("Dados pessoais novo");
    await userEvent.type(name, "!");
    await userEvent.click(back);
    await waitFor(() =>
      expect(screen.getByTestId("path")).toHaveTextContent(
        "/settings?tab=custom-fields",
      ),
    );
    expect(customFields.updateTemplate).toHaveBeenCalledTimes(2);
  });

  it("offers to keep editing an incomplete draft before leaving", async () => {
    open("new");
    await userEvent.type(
      await screen.findByLabelText(/^Nome do modelo/),
      "Ficha",
    );
    const back = screen.getByRole("link", { name: "Voltar aos modelos" });
    await userEvent.click(back);
    const prompt = within(await screen.findByRole("alertdialog"));
    await userEvent.click(
      prompt.getByRole("button", { name: "Continuar editando" }),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByLabelText(/^Nome do modelo/)).toHaveValue("Ficha");
    await userEvent.click(back);
    await userEvent.click(
      await screen.findByRole("button", { name: "Descartar e sair" }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("path")).toHaveTextContent(
        "/settings?tab=custom-fields",
      ),
    );
    expect(customFields.createTemplate).not.toHaveBeenCalled();
  });

  it("pastes unique options in order and flags a repeated entry", async () => {
    const user = userEvent.setup();
    open("new");
    await user.click(await screen.findByRole("button", { name: /^Seleção / }));
    const modal = await dialog("Adicionar campo");
    const input = modal.getByLabelText("Nova opção");
    await user.click(input);
    await user.paste("Prata\n Ouro \nPRATA\n\nDiamante");
    expect(modal.getByLabelText("Opção 1")).toHaveValue("Prata");
    expect(modal.getByLabelText("Opção 2")).toHaveValue("Ouro");
    expect(modal.getByLabelText("Opção 3")).toHaveValue("Diamante");
    expect(modal.queryByLabelText("Opção 4")).toBeNull();
    await user.type(input, "ouro{Enter}");
    expect(modal.getByText("Há opções repetidas")).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, "Bronze");
    await user.click(modal.getByRole("button", { name: "Adicionar opção" }));
    expect(input).toHaveFocus();
    expect(modal.getByLabelText("Opção 4")).toHaveValue("Bronze");
  });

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
    await saveTo();
    await waitFor(() =>
      expect(customFields.updateTemplate).toHaveBeenCalledWith(
        "t1",
        expect.objectContaining({
          name: "Dados pessoais 2",
          updatedAt: template.updatedAt,
          applyToLinked: false,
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
    await saveTo();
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
    await saveTo();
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

  it("says what another type does to a field with answers", async () => {
    open("t1");
    await userEvent.click(await screen.findByRole("button", { name: "CPF" }));
    const modal = await dialog("Editar campo");
    expect(modal.getByText(/2 registros já responderam/)).toBeInTheDocument();
    await userEvent.click(modal.getByRole("radio", { name: /^Data/ }));
    expect(modal.getByText(/vira um campo novo e vazio/)).toBeInTheDocument();
    await userEvent.type(modal.getByLabelText("Nome do campo"), " do titular");
    await userEvent.click(modal.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(labels()).toEqual(["CPF do titular", "Nascimento", "RG"]),
    );
  });

  it("stops following a template that was deleted meanwhile", async () => {
    customFields.getTemplate.mockResolvedValueOnce({
      ...detail,
      outdatedCount: 1,
      rollout: "RUNNING",
    });
    customFields.getTemplate.mockRejectedValue(
      new AppError("gone", "CUSTOM_FIELD_TEMPLATE_NOT_FOUND", 404),
    );
    open("t1");
    await screen.findByLabelText(/^Nome do modelo/);
    await waitFor(() =>
      expect(customFields.getTemplate).toHaveBeenCalledTimes(2),
    );
    await waitFor(() =>
      expect(screen.queryByText(/Atualizando quem já usa/)).toBeNull(),
    );
  });

  it("asks where the changes go, and takes them to everyone in the background", async () => {
    customFields.updateTemplate.mockResolvedValue({
      ...detail,
      updatedAt: "2027-02-01T00:00:00.000Z",
      outdatedCount: 3,
      rollout: "RUNNING",
    });
    customFields.getTemplate.mockResolvedValueOnce(detail);
    let left = { ...detail, outdatedCount: 1, rollout: "RUNNING" };
    customFields.getTemplate.mockImplementation(async () => left);
    open("t1");
    await screen.findByLabelText(/^Nome do modelo/);
    await act("CPF", "Excluir");
    await userEvent.click(
      await screen.findByRole("button", { name: "Excluir" }),
    );
    await waitFor(() => expect(labels()).toEqual(["Nascimento", "RG"]));

    await userEvent.click(button("Salvar"));
    const modal = await dialog("Onde aplicar as mudanças?");
    expect(modal.getByText(/2 contatos e 1 negócio\.$/)).toBeInTheDocument();
    expect(
      modal.getByText(/Sai o campo: CPF \(fica onde há resposta/),
    ).toBeInTheDocument();
    expect(
      modal.getByRole("radio", { name: /Só nos próximos vínculos/ }),
    ).toBeChecked();
    expect(customFields.updateTemplate).not.toHaveBeenCalled();
    await userEvent.click(modal.getByRole("radio", { name: /Também em quem/ }));
    await userEvent.click(modal.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(customFields.updateTemplate).toHaveBeenCalledWith(
        "t1",
        expect.objectContaining({ applyToLinked: true }),
      ),
    );
    expect(
      await screen.findByText(/Falta 1 registro/, {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    // What is typed meanwhile stays.
    await userEvent.type(screen.getByLabelText(/^Nome do modelo/), " 2");
    left = { ...left, outdatedCount: 0, rollout: null as never };
    await waitFor(
      () => expect(screen.queryByText(/Atualizando quem já usa/)).toBeNull(),
      { timeout: 5000 },
    );
    expect(toaster.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: "Todos os registros estão na versão atual",
      }),
    );
    expect(screen.getByLabelText(/^Nome do modelo/)).toHaveValue(
      "Dados pessoais 2",
    );
  }, 15_000);

  it("asks when contacts arrived while it was being written", async () => {
    customFields.getTemplate.mockResolvedValueOnce({
      ...detail,
      contactCount: 0,
      dealCount: 0,
    });
    open("t1");
    await userEvent.type(await screen.findByLabelText(/^Nome do modelo/), " 2");
    await userEvent.click(button("Salvar"));
    const modal = await dialog("Onde aplicar as mudanças?");
    expect(modal.getByText(/2 contatos e 1 negócio\.$/)).toBeInTheDocument();
    expect(customFields.updateTemplate).not.toHaveBeenCalled();
  });

  it("does not save over somebody else's version after updating everyone", async () => {
    customFields.getTemplate.mockResolvedValue({ ...detail, outdatedCount: 2 });
    customFields.applyTemplate.mockResolvedValue({
      ...detail,
      name: "De outra pessoa",
      updatedAt: "2027-03-01T00:00:00.000Z",
    });
    open("t1");
    await userEvent.type(await screen.findByLabelText(/^Nome do modelo/), " 2");
    await userEvent.click(button("Atualizar todos"));
    const confirm = within(await screen.findByRole("alertdialog"));
    await userEvent.click(
      confirm.getByRole("button", { name: "Atualizar todos" }),
    );
    await waitFor(() =>
      expect(screen.queryByText(/usam uma versão anterior/)).toBeNull(),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByLabelText(/^Nome do modelo/)).toHaveValue(
      "Dados pessoais 2",
    );
    await saveTo();
    await waitFor(() =>
      expect(customFields.updateTemplate).toHaveBeenCalledWith(
        "t1",
        expect.objectContaining({ updatedAt: template.updatedAt }),
      ),
    );
  });

  it("saves without asking what changes no record", async () => {
    open("t1");
    await userEvent.click(await screen.findByLabelText("Em novos negócios"));
    await userEvent.click(button("Salvar"));
    await waitFor(() =>
      expect(customFields.updateTemplate).toHaveBeenCalledWith(
        "t1",
        expect.objectContaining({ appliesToDeals: true, applyToLinked: false }),
      ),
    );
  });

  it("takes everyone to the last version later, and tries again what stopped", async () => {
    customFields.getTemplate.mockResolvedValue({ ...detail, outdatedCount: 2 });
    customFields.applyTemplate.mockResolvedValue({
      ...detail,
      outdatedCount: 2,
      rollout: "RUNNING",
    });
    open("t1");
    await userEvent.click(
      await screen.findByRole("button", { name: "Atualizar todos" }),
    );
    customFields.getTemplate.mockResolvedValue({
      ...detail,
      outdatedCount: 1,
      rollout: "FAILED",
    });
    const confirm = within(await screen.findByRole("alertdialog"));
    await userEvent.click(
      confirm.getByRole("button", { name: "Atualizar todos" }),
    );
    expect(
      await screen.findByText(/1 registro ficou na versão anterior/),
    ).toBeInTheDocument();
    customFields.getTemplate.mockReturnValue(new Promise(() => {}));
    await userEvent.click(button("Tentar de novo"));
    expect(await screen.findByText(/Faltam 2 registros/)).toBeInTheDocument();
    expect(customFields.applyTemplate).toHaveBeenCalledTimes(2);
  });

  it("only shows an archived one, until it is reactivated", async () => {
    customFields.getTemplate.mockResolvedValue({ ...detail, isArchived: true });
    customFields.archiveTemplate.mockResolvedValue(detail);
    open("t1");
    await screen.findByText(/Modelo arquivado\./);
    const body = document.querySelector("[data-cy=custom-template-editor]");
    expect(body).toHaveAttribute("inert");
    expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull();
    await userEvent.click(button("Reativar"));
    await waitFor(() => expect(body).not.toHaveAttribute("inert"));
    expect(customFields.archiveTemplate).toHaveBeenCalledWith("t1", false);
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
      await screen.findByText(/2 registros têm resposta neste campo/),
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

  it("is only for who has contacts or deals", async () => {
    seat.active = { role: "ADMIN", features: ["AI_ACTIONS"] };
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
