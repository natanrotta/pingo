import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { makeCustomTemplate } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const customFields = vi.hoisted(() => ({
  listTemplates: vi.fn(),
  getTemplate: vi.fn(),
  deleteTemplate: vi.fn(),
  archiveTemplate: vi.fn(),
}));
vi.mock("@/core/di/repositories", () => ({ repositories: { customFields } }));

const { TemplatesPanel } = await import("./TemplatesPanel");

const template = makeCustomTemplate({
  appliesToContacts: true,
  fields: [{ id: "f1", label: "CPF" }],
});
const detail = {
  ...template,
  fields: template.fields.map((field) => ({ ...field, answerCount: 2 })),
  contactCount: 2,
  dealCount: 1,
  outdatedCount: 0,
  unlinkedCount: 1,
  rollout: null,
};
const act = async (item: string) => {
  await userEvent.click(
    await screen.findByRole("button", { name: `Ações de ${template.name}` }),
  );
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
};

beforeEach(() => {
  vi.resetAllMocks();
  customFields.listTemplates.mockResolvedValue([template]);
  customFields.getTemplate.mockResolvedValue(detail);
  customFields.deleteTemplate.mockResolvedValue(undefined);
  customFields.archiveTemplate.mockResolvedValue(detail);
});

describe("TemplatesPanel", () => {
  it("leads to the editor, of a new one and of each", async () => {
    renderWithProviders(<TemplatesPanel />);
    expect(
      await screen.findByRole("link", { name: template.name }),
    ).toHaveAttribute("href", `/settings/custom-fields/${template.id}`);
    expect(screen.getByRole("link", { name: "Novo modelo" })).toHaveAttribute(
      "href",
      "/settings/custom-fields/new",
    );
  });

  it("finds templates by field label without accents", async () => {
    const company = makeCustomTemplate({
      id: "company",
      name: "Empresa",
      fields: [{ id: "f2", label: "Razão social" }],
    });
    customFields.listTemplates.mockResolvedValue([template, company]);
    renderWithProviders(<TemplatesPanel />);
    await userEvent.type(await screen.findByRole("textbox"), "razao");
    expect(screen.getByRole("link", { name: "Empresa" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: template.name })).toBeNull();
  });

  it("says who loses the data, and deletes once the name is written", async () => {
    renderWithProviders(<TemplatesPanel />);
    await act("Excluir");
    expect(
      await screen.findByText("2 contatos e 1 negócio vão perder os dados"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/guardado em 1 registro já desvinculado/),
    ).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "Excluir" });
    const written = screen.getByLabelText(/para confirmar/);
    await userEvent.type(written, "Dados");
    expect(confirm).toBeDisabled();
    await userEvent.type(written, "{Enter}");
    expect(customFields.deleteTemplate).not.toHaveBeenCalled();
    await userEvent.type(written, " pessoais");
    await userEvent.click(confirm);
    await waitFor(() =>
      expect(customFields.deleteTemplate).toHaveBeenCalledWith(template.id),
    );
  });

  it("deletes an archived one the same way, with no archiving to offer", async () => {
    const archived = { isArchived: true };
    customFields.listTemplates.mockResolvedValue([
      { ...template, ...archived },
    ]);
    customFields.getTemplate.mockResolvedValue({ ...detail, ...archived });
    renderWithProviders(<TemplatesPanel />);
    await act("Excluir");
    await screen.findByText(/vão perder os dados/);
    expect(screen.queryByText(/arquive o modelo/)).toBeNull();
    await userEvent.type(
      screen.getByLabelText(/para confirmar/),
      `${template.name}{Enter}`,
    );
    await waitFor(() =>
      expect(customFields.deleteTemplate).toHaveBeenCalledWith(template.id),
    );
  });

  it("does not delete while who loses the data is unknown", async () => {
    customFields.getTemplate.mockRejectedValue(new Error("offline"));
    renderWithProviders(<TemplatesPanel />);
    await act("Excluir");
    const retry = await screen.findByRole("button", { name: "Tentar de novo" });
    expect(screen.queryByRole("button", { name: "Excluir" })).toBeNull();
    customFields.getTemplate.mockResolvedValue({
      ...detail,
      contactCount: 0,
      dealCount: 0,
      unlinkedCount: 0,
    });
    await userEvent.click(retry);
    expect(
      await screen.findByText(/Nenhum contato ou negócio usa este modelo/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Excluir" })).toBeDisabled();
  });

  it("confirms before archiving", async () => {
    renderWithProviders(<TemplatesPanel />);
    await act("Arquivar");
    expect(
      await screen.findByText(/deixam de aparecer nos contatos e negócios/),
    ).toBeInTheDocument();
    expect(customFields.archiveTemplate).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Arquivar" }));
    await waitFor(() =>
      expect(customFields.archiveTemplate).toHaveBeenCalledWith(
        template.id,
        true,
      ),
    );
  });

  it("shows the archived ones last, to reactivate", async () => {
    customFields.listTemplates.mockResolvedValue([
      { ...template, isArchived: true },
      makeCustomTemplate({ id: "t2", name: "Empresa" }),
    ]);
    renderWithProviders(<TemplatesPanel />);
    expect(await screen.findByText("Arquivado")).toBeInTheDocument();
    expect(
      screen
        .getAllByRole("button", { name: /^Ações de/ })
        .map((each) => each.getAttribute("aria-label")),
    ).toEqual(["Ações de Empresa", "Ações de Dados pessoais"]);
    await act("Reativar");
    await waitFor(() =>
      expect(customFields.archiveTemplate).toHaveBeenCalledWith(
        template.id,
        false,
      ),
    );
  });
});
