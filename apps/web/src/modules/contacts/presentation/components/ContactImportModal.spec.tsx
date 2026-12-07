import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { makeContactImport } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const contactImports = vi.hoisted(() => ({
  active: vi.fn(),
  get: vi.fn(),
  upload: vi.fn(),
  start: vi.fn(),
  cancel: vi.fn(),
  remove: vi.fn(),
  list: vi.fn(),
}));
vi.mock("@/core/di/repositories", () => ({
  repositories: { contactImports },
}));

const { ContactImportModal } = await import("./ContactImportModal");
const { openContactImportModal, closeContactImportModal } = await import(
  "@/modules/contacts/presentation/hooks/useContactImportModal"
);

const PREVIEW = {
  import: makeContactImport({ status: "PENDING", totalRows: 2, processedRows: 0 }),
  headers: ["Nome", "Email", "Cidade"],
  previewRows: [
    ["Ana", "ana@x.com", "SP"],
    ["Bia", "bia@x.com", "RJ"],
  ],
  detectedMapping: { Nome: "name", Email: "email" },
};

const open = async () => {
  renderWithProviders(<ContactImportModal />);
  act(() => openContactImportModal());
  return within(await screen.findByRole("dialog"));
};

describe("ContactImportModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    act(() => closeContactImportModal());
    contactImports.active.mockResolvedValue(null);
    contactImports.list.mockResolvedValue({ imports: [], nextCursor: null });
  });

  it("uploads, maps, confirms and starts an import, then closes", async () => {
    const user = userEvent.setup();
    contactImports.upload.mockResolvedValue(PREVIEW);
    contactImports.start.mockResolvedValue(
      makeContactImport({ status: "PROCESSING", totalRows: 2, processedRows: 0 }),
    );
    const modal = await open();
    expect(modal.getByText("O que você quer fazer?")).toBeInTheDocument();

    await user.click(modal.getByText("Importar novo"));
    expect(modal.getByText("Etapa 1 de 4 · Enviar arquivo")).toBeInTheDocument();
    const file = new File(["Nome,Email\nAna,ana@x.com"], "lista.csv", {
      type: "text/csv",
    });
    await user.upload(
      document.querySelector<HTMLInputElement>('[data-cy="contact-import-file"]')!,
      file,
    );

    expect(
      await modal.findByText("Etapa 2 de 4 · Mapear colunas"),
    ).toBeInTheDocument();
    expect(modal.getByLabelText("Campo da coluna Email")).toHaveValue("email");
    expect(modal.getByLabelText("Campo da coluna Cidade")).toHaveValue("");

    await user.click(modal.getByRole("button", { name: "Continuar" }));
    expect(modal.getByText("Etapa 3 de 4 · Confirmar")).toBeInTheDocument();
    expect(modal.getByText("Cidade")).toBeInTheDocument();
    expect(modal.getByText(/Vamos importar/)).toHaveTextContent(
      "Vamos importar 2 linhas.",
    );

    await user.click(modal.getByRole("button", { name: "Iniciar import" }));
    expect(contactImports.start).toHaveBeenCalledWith("imp1", {
      Nome: "name",
      Email: "email",
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("will not start without an e-mail or phone column", async () => {
    const user = userEvent.setup();
    contactImports.upload.mockResolvedValue({
      ...PREVIEW,
      detectedMapping: { Nome: "name" },
    });
    const modal = await open();
    await user.click(modal.getByText("Importar novo"));
    await user.upload(
      document.querySelector<HTMLInputElement>('[data-cy="contact-import-file"]')!,
      new File(["x"], "lista.csv", { type: "text/csv" }),
    );
    await user.click(await modal.findByRole("button", { name: "Continuar" }));
    expect(modal.getByText("Mapeie um identificador")).toBeInTheDocument();
    expect(modal.getByRole("button", { name: "Iniciar import" })).toBeDisabled();
  });

  it("refuses a file that is not a CSV without sending it", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const modal = await open();
    await user.click(modal.getByText("Importar novo"));
    await user.upload(
      document.querySelector<HTMLInputElement>('[data-cy="contact-import-file"]')!,
      new File(["x"], "lista.xlsx"),
    );
    expect(contactImports.upload).not.toHaveBeenCalled();
  });

  it("opens on the progress of the import running", async () => {
    contactImports.active.mockResolvedValue(makeContactImport());
    renderWithProviders(<ContactImportModal />);
    await waitFor(() => expect(contactImports.active).toHaveBeenCalled());
    // The import is known before the modal opens (the widget read it).
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    act(() => openContactImportModal());
    const modal = within(await screen.findByRole("dialog"));
    expect(
      await modal.findByText("Etapa 4 de 4 · Progresso"),
    ).toBeInTheDocument();
    expect(modal.getByText("4 de 10 linhas")).toBeInTheDocument();
    expect(
      modal.getByRole("button", { name: "Cancelar importação" }),
    ).toBeInTheDocument();
  });

  it("lists the history and deletes a record after confirming", async () => {
    const user = userEvent.setup();
    contactImports.list.mockResolvedValue({
      imports: [makeContactImport({ status: "COMPLETED", fileName: "base.csv" })],
      nextCursor: null,
    });
    contactImports.remove.mockResolvedValue(undefined);
    const modal = await open();
    await user.click(modal.getByText("Ver imports"));
    expect(await modal.findByText("base.csv")).toBeInTheDocument();
    expect(modal.getByText("Concluído")).toBeInTheDocument();

    await user.click(modal.getByRole("button", { name: "Apagar" }));
    const confirm = await screen.findByRole("alertdialog");
    await user.click(within(confirm).getByRole("button", { name: "Apagar" }));
    expect(contactImports.remove).toHaveBeenCalledWith("imp1");
  });
});
