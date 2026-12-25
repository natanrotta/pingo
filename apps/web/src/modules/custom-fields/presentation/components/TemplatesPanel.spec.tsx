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
  isInUse: true,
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

  it("deletes one no record ever had", async () => {
    customFields.getTemplate.mockResolvedValue({ ...detail, isInUse: false });
    renderWithProviders(<TemplatesPanel />);
    await act("Excluir");
    const confirm = await screen.findByRole("button", { name: "Excluir" });
    await waitFor(() => expect(confirm).toBeEnabled());
    await userEvent.click(confirm);
    await waitFor(() =>
      expect(customFields.deleteTemplate).toHaveBeenCalledWith(template.id),
    );
  });

  it("offers to archive, not to delete, one that was used", async () => {
    renderWithProviders(<TemplatesPanel />);
    await act("Excluir");
    expect(
      await screen.findByText(/já foi usado não pode ser excluído/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Arquivar" }));
    await waitFor(() =>
      expect(customFields.archiveTemplate).toHaveBeenCalledWith(
        template.id,
        true,
      ),
    );
    expect(customFields.deleteTemplate).not.toHaveBeenCalled();
  });

  it("confirms before archiving", async () => {
    renderWithProviders(<TemplatesPanel />);
    await act("Arquivar");
    expect(
      await screen.findByText(/Quem já usa continua com os campos/),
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
