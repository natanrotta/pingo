import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RecordCustomFields } from "@/modules/custom-fields/domain/entities/CustomField";
import { makeCustomTemplate } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const customFields = vi.hoisted(() => ({
  listTemplates: vi.fn(),
  createTemplate: vi.fn(),
  getRecord: vi.fn(),
  linkTemplate: vi.fn(),
  unlinkTemplate: vi.fn(),
  upgradeTemplate: vi.fn(),
  hideField: vi.fn(),
  saveValues: vi.fn(),
}));
vi.mock("@/core/di/repositories", () => ({ repositories: { customFields } }));
const seat = vi.hoisted(() => ({ role: "MEMBER" }));
vi.mock("@/modules/auth/presentation/context/useAuth", () => ({
  useAuth: () => ({
    user: { active: { role: seat.role, features: ["CONTACTS", "PIPELINE"] } },
  }),
}));

const { RecordFieldsPanel } = await import("./RecordFieldsPanel");
const { useRecordFieldsForm } =
  await import("@/modules/custom-fields/presentation/hooks/useRecordFieldsForm");

function Harness() {
  const form = useRecordFieldsForm("deal", "d1");
  return (
    <>
      <RecordFieldsPanel form={form} />
      <button disabled={!form.hasChanges} onClick={() => void form.save()}>
        Salvar tudo
      </button>
    </>
  );
}

const personal = makeCustomTemplate({
  id: "t1",
  name: "Dados pessoais",
  fields: [
    { id: "cpf", label: "CPF", isRequired: true },
    { id: "old", label: "RG" },
  ],
});
const company = makeCustomTemplate({ id: "t2", name: "Empresa" });
const recordWith = (
  cpf: string | null,
  isOutdated = false,
): RecordCustomFields => ({
  templates: [
    {
      ...personal,
      isOutdated,
      fields: [
        { ...personal.fields[0]!, value: cpf, isArchived: false },
        { ...personal.fields[1]!, value: "4.555", isArchived: true },
      ],
    },
  ],
});
const saveButton = () => screen.getByRole("button", { name: "Salvar tudo" });

beforeEach(() => {
  vi.resetAllMocks();
  seat.role = "MEMBER";
  customFields.listTemplates.mockResolvedValue([personal, company]);
  customFields.getRecord.mockResolvedValue(recordWith("1"));
  customFields.saveValues.mockResolvedValue(recordWith(null));
  customFields.linkTemplate.mockResolvedValue(recordWith("1"));
  customFields.unlinkTemplate.mockResolvedValue({ templates: [] });
});

describe("RecordFieldsPanel", () => {
  it("places the template name and unlink action above even a single group", async () => {
    renderWithProviders(<Harness />);
    await screen.findByLabelText(/^CPF/);
    const heading = screen.getByRole("heading", { name: "Dados pessoais" });
    expect(
      heading.compareDocumentPosition(screen.getByLabelText(/^CPF/)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByRole("separator")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Desvincular Dados pessoais" }),
    ).toBeEnabled();
  });

  it("names and separates each group when more than one template is linked", async () => {
    customFields.getRecord.mockResolvedValue({
      templates: [...recordWith("1").templates, { ...company, fields: [] }],
    });
    renderWithProviders(<Harness />);
    await screen.findByLabelText(/^CPF/);
    expect(
      screen.getAllByRole("heading").map((node) => node.textContent),
    ).toEqual(["Dados pessoais", "Empresa"]);
    expect(screen.getAllByRole("separator")).toHaveLength(2);
    expect(
      screen.getAllByRole("button", { name: "Vincular modelo" }),
    ).toHaveLength(1);
  });

  it("warns about a blank required field, and lets it be saved", async () => {
    renderWithProviders(<Harness />);
    const cpf = await screen.findByLabelText(/^CPF/);
    expect(saveButton()).toBeDisabled();
    await userEvent.clear(cpf);
    expect(
      await screen.findByText(/Você pode salvar mesmo assim/),
    ).toBeInTheDocument();
    await userEvent.click(saveButton());
    await waitFor(() =>
      expect(customFields.saveValues).toHaveBeenCalledWith("deal", "d1", {
        cpf: null,
      }),
    );
    await waitFor(() => expect(saveButton()).toBeDisabled());
  });

  it("shows the answer of a field that left the template, read only", async () => {
    renderWithProviders(<Harness />);
    expect(await screen.findByText("RG: 4.555")).toBeInTheDocument();
    expect(screen.queryByLabelText(/^RG/)).toBeNull();
  });

  it("goes to the newer version only when asked, with nothing unsaved", async () => {
    customFields.getRecord.mockResolvedValue(recordWith("1", true));
    customFields.upgradeTemplate.mockResolvedValue(recordWith("1"));
    renderWithProviders(<Harness />);
    const cpf = await screen.findByLabelText(/^CPF/);
    const upgrade = screen.getByRole("button", { name: "Atualizar" });
    await userEvent.type(cpf, "2");
    expect(upgrade).toBeDisabled();
    await userEvent.type(cpf, "{Backspace}");
    await userEvent.click(upgrade);
    const confirm = within(await screen.findByRole("alertdialog"));
    expect(customFields.upgradeTemplate).not.toHaveBeenCalled();
    await userEvent.click(confirm.getByRole("button", { name: "Atualizar" }));
    await waitFor(() =>
      expect(screen.queryByText(/Há uma versão mais nova/)).toBeNull(),
    );
    expect(customFields.upgradeTemplate).toHaveBeenCalledWith(
      "deal",
      "d1",
      "t1",
    );
  });

  it("takes a field out of this record only, one outside its version too", async () => {
    const [shown] = recordWith("1").templates;
    customFields.hideField.mockResolvedValue({
      templates: [{ ...shown!, fields: [shown!.fields[1]!] }],
    });
    renderWithProviders(<Harness />);
    expect(
      await screen.findByRole("button", { name: "Remover RG daqui" }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Remover CPF daqui" }),
    );
    expect(
      await screen.findByText(/O campo sai só deste registro/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remover" }));
    expect(
      await screen.findByText(/Todos os campos deste modelo foram removidos/),
    ).toBeInTheDocument();
    expect(customFields.hideField).toHaveBeenCalledWith(
      "deal",
      "d1",
      "t1",
      "cpf",
    );
  });

  it("says that what leaves an archived template needs it back first", async () => {
    const [shown] = recordWith("1").templates;
    customFields.getRecord.mockResolvedValue({
      templates: [{ ...shown!, isArchived: true }],
    });
    renderWithProviders(<Harness />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Desvincular Dados pessoais" }),
    );
    expect(
      await screen.findByText(/para vincular de novo, será preciso reativar/),
    ).toBeInTheDocument();
  });

  const openLinking = async () => {
    renderWithProviders(<Harness />);
    await screen.findByLabelText(/^CPF/);
    await userEvent.click(
      screen.getByRole("button", { name: "Vincular modelo" }),
    );
    return within(
      await screen.findByRole("dialog", { name: "Vincular modelo" }),
    );
  };

  it("creates in place, keeps previous selections and waits for confirmation", async () => {
    seat.role = "ADMIN";
    const created = makeCustomTemplate({
      id: "new",
      name: "Visita",
      fields: [{ id: "day", label: "Dia", type: "DATE" }],
    });
    customFields.createTemplate.mockImplementation(async () => {
      customFields.listTemplates.mockResolvedValue([
        personal,
        company,
        created,
      ]);
      return created;
    });
    const dialog = await openLinking();
    await userEvent.click(
      await dialog.findByRole("checkbox", { name: "Empresa" }),
    );
    await userEvent.click(dialog.getByRole("button", { name: "Criar modelo" }));
    await userEvent.type(
      await screen.findByLabelText(/^Nome do modelo/),
      "Visita",
    );
    await userEvent.click(screen.getByRole("button", { name: /^Data / }));
    await userEvent.type(await screen.findByLabelText("Nome do campo"), "Dia");
    await userEvent.click(screen.getByRole("button", { name: "Adicionar" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Criar e selecionar" }),
    );
    expect(
      await screen.findByRole("checkbox", { name: "Visita" }),
    ).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Empresa" })).toBeChecked();
    expect(customFields.linkTemplate).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Vincular 2" }));
    await waitFor(() =>
      expect(customFields.linkTemplate).toHaveBeenCalledWith(
        "deal",
        "d1",
        "new",
      ),
    );
  });

  it("links at once what was picked among the templates it does not have", async () => {
    const third = makeCustomTemplate({ id: "t3", name: "Contrato" });
    customFields.listTemplates.mockResolvedValue([
      personal,
      company,
      third,
      makeCustomTemplate({ id: "t4", name: "Antigo", isArchived: true }),
    ]);
    const dialog = await openLinking();
    expect(await dialog.findAllByRole("checkbox")).toHaveLength(2);
    expect(dialog.getByText("4 de 5 vagas livres")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Vincular" })).toBeDisabled();
    expect(
      dialog.getByRole("button", { name: "Criar modelo" }),
    ).toBeInTheDocument();

    await userEvent.click(dialog.getByRole("checkbox", { name: "Empresa" }));
    // What the search hides stays picked.
    await userEvent.type(dialog.getByRole("textbox"), "contr");
    expect(dialog.getAllByRole("checkbox")).toHaveLength(1);
    await userEvent.click(dialog.getByRole("checkbox", { name: "Contrato" }));
    expect(dialog.getByText("2 de 5 vagas livres")).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Vincular 2" }));
    await waitFor(() =>
      expect(customFields.linkTemplate.mock.calls).toEqual([
        ["deal", "d1", "t2"],
        ["deal", "d1", "t3"],
      ]),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the modal open with what a refusal left to link", async () => {
    const others = ["Contrato", "Endereço"].map((name, index) =>
      makeCustomTemplate({ id: `x${index}`, name }),
    );
    customFields.listTemplates.mockResolvedValue([
      personal,
      company,
      ...others,
    ]);
    const linked: RecordCustomFields = {
      templates: [
        ...recordWith("1").templates,
        { ...company, isOutdated: false, fields: [] },
      ],
    };
    customFields.linkTemplate.mockImplementation(
      async (_kind: string, _id: string, templateId: string) => {
        if (templateId !== company.id) throw new Error("refused");
        customFields.getRecord.mockResolvedValue(linked);
        return linked;
      },
    );
    const dialog = await openLinking();
    for (const name of ["Empresa", "Contrato", "Endereço"])
      await userEvent.click(await dialog.findByRole("checkbox", { name }));
    await userEvent.click(dialog.getByRole("button", { name: "Vincular 3" }));
    expect(
      await dialog.findByRole("button", { name: "Vincular 2" }),
    ).toBeInTheDocument();
    expect(customFields.linkTemplate).toHaveBeenCalledTimes(2);
    expect(dialog.queryByRole("checkbox", { name: "Empresa" })).toBeNull();
    expect(dialog.getByRole("checkbox", { name: "Endereço" })).toBeChecked();
    expect(dialog.getByText("1 de 5 vagas livres")).toBeInTheDocument();
  });

  it("keeps what is typed while a save is on its way", async () => {
    let finish = (_: RecordCustomFields) => {};
    customFields.saveValues.mockReturnValue(
      new Promise<RecordCustomFields>((resolve) => (finish = resolve)),
    );
    renderWithProviders(<Harness />);
    const cpf = await screen.findByLabelText(/^CPF/);
    await userEvent.type(cpf, "2");
    await userEvent.click(saveButton());
    await userEvent.type(cpf, "3");
    finish(recordWith("12"));
    await waitFor(() => expect(customFields.saveValues).toHaveBeenCalled());
    await waitFor(() => expect(cpf).toHaveValue("123"));
    expect(saveButton()).toBeEnabled();
  });

  it("picks no more than the slots left", async () => {
    customFields.listTemplates.mockResolvedValue(
      ["a", "b", "c", "d", "e"].map((id) =>
        makeCustomTemplate({ id, name: id }),
      ),
    );
    const dialog = await openLinking();
    for (const name of ["a", "b", "c", "d"])
      await userEvent.click(await dialog.findByRole("checkbox", { name }));
    expect(dialog.getByRole("checkbox", { name: "e" })).toBeDisabled();
    expect(dialog.getByRole("checkbox", { name: "a" })).toBeEnabled();
  });

  it("asks even for an empty template and keeps the fields on cancel", async () => {
    customFields.getRecord.mockResolvedValue({
      templates: [
        {
          ...personal,
          fields: [{ ...personal.fields[0]!, value: null, isArchived: false }],
        },
      ],
    });
    renderWithProviders(<Harness />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Desvincular Dados pessoais" }),
    );
    const confirm = await screen.findByRole("alertdialog", {
      name: "Desvincular Dados pessoais?",
    });
    await userEvent.click(
      within(confirm).getByRole("button", { name: "Cancelar" }),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(customFields.unlinkTemplate).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^CPF/)).toBeInTheDocument();
  });

  it("confirms before taking out a template with answers", async () => {
    renderWithProviders(<Harness />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Desvincular Dados pessoais" }),
    );
    expect(customFields.unlinkTemplate).not.toHaveBeenCalled();
    await userEvent.click(
      await screen.findByRole("button", { name: "Desvincular" }),
    );
    expect(
      await screen.findByText("Nenhum modelo vinculado"),
    ).toBeInTheDocument();
    expect(customFields.unlinkTemplate).toHaveBeenCalledWith(
      "deal",
      "d1",
      "t1",
    );
  });
});
