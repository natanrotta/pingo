import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { makeCustomTemplate } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const customFields = vi.hoisted(() => ({
  listTemplates: vi.fn(),
  getTemplate: vi.fn(),
  deleteTemplate: vi.fn(),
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
};

beforeEach(() => {
  vi.resetAllMocks();
  customFields.listTemplates.mockResolvedValue([template]);
  customFields.getTemplate.mockResolvedValue(detail);
  customFields.deleteTemplate.mockResolvedValue(undefined);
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

  it("says who loses the fields before deleting", async () => {
    renderWithProviders(<TemplatesPanel />);
    await userEvent.click(
      await screen.findByRole("button", { name: `Ações de ${template.name}` }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Excluir" }),
    );
    expect(
      await screen.findByText(/somem de 2 contatos e 1 negócio/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Excluir" }));
    await waitFor(() =>
      expect(customFields.deleteTemplate).toHaveBeenCalledWith(template.id),
    );
  });
});
