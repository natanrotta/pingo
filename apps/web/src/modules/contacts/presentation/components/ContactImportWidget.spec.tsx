import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AppError } from "@/core/errors/AppError";
import { makeContactImport } from "@/test/factories";
import { fakeLiveEvents } from "@/test/liveEvents";
import { renderWithProviders } from "@/test/render";

const contactImports = vi.hoisted(() => ({
  active: vi.fn(),
  get: vi.fn(),
  cancel: vi.fn(),
  list: vi.fn(),
}));
vi.mock("@/core/di/repositories", () => ({
  repositories: { contactImports },
}));

const { ContactImportWidget, CONTACT_IMPORT_HIDE_MS } = await import(
  "./ContactImportWidget"
);

const render = () => {
  const live = fakeLiveEvents();
  renderWithProviders(
    <live.Provider>
      <ContactImportWidget />
    </live.Provider>,
  );
  return live;
};
const widget = async () =>
  within(
    await screen.findByRole("region", { name: "Importação de contatos" }),
  );

describe("ContactImportWidget", () => {
  beforeEach(() => {
    contactImports.active.mockReset();
    contactImports.get.mockReset();
    contactImports.cancel.mockReset();
    contactImports.list.mockResolvedValue({ imports: [], nextCursor: null });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows nothing with no import running", async () => {
    contactImports.active.mockResolvedValue(null);
    render();
    await waitFor(() => expect(contactImports.active).toHaveBeenCalled());
    expect(
      screen.queryByRole("region", { name: "Importação de contatos" }),
    ).toBeNull();
  });

  it("follows the progress the live stream tells, then how it ended", async () => {
    contactImports.active.mockResolvedValue(makeContactImport());
    contactImports.get.mockResolvedValue(
      makeContactImport({
        status: "COMPLETED",
        processedRows: 10,
        counters: { created: 7, updated: 1, skipped: 1, failed: 1 },
      }),
    );
    const live = render();
    const card = await widget();
    expect(card.getByText("Importando contatos")).toBeInTheDocument();
    expect(card.getByText("4/10")).toBeInTheDocument();

    await live.emit({
      type: "contact_import.progress",
      deviceId: null,
      contactImport: {
        id: "imp1",
        status: "PROCESSING",
        totalRows: 10,
        processedRows: 8,
        counters: { created: 5, updated: 1, skipped: 1, failed: 1 },
      },
    });
    await waitFor(() => expect(card.getByText("8/10")).toBeInTheDocument());

    await live.emit({
      type: "contact_import.progress",
      deviceId: null,
      contactImport: {
        id: "imp1",
        status: "COMPLETED",
        totalRows: 10,
        processedRows: 10,
        counters: { created: 7, updated: 1, skipped: 1, failed: 1 },
      },
    });
    expect(await card.findByText("Import concluído")).toBeInTheDocument();
    expect(card.getByText("7 importados")).toBeInTheDocument();
  });

  it("an ended import is read once the one followed is no longer running", async () => {
    contactImports.active
      .mockResolvedValueOnce(makeContactImport())
      .mockResolvedValue(null);
    contactImports.get.mockResolvedValue(
      makeContactImport({ status: "FAILED", errorCode: "CONTACT_IMPORT_EMPTY" }),
    );
    const live = render();
    await widget();
    await live.resync();
    const card = await widget();
    expect(await card.findByText("Import falhou")).toBeInTheDocument();
    expect(
      card.getByText("O arquivo não tinha linhas para importar."),
    ).toBeInTheDocument();
  });

  it("cancels after confirming", async () => {
    const user = userEvent.setup();
    contactImports.active.mockResolvedValue(makeContactImport());
    contactImports.cancel.mockResolvedValue(
      makeContactImport({ status: "CANCELED" }),
    );
    render();
    const card = await widget();
    await user.click(card.getByRole("button", { name: "Cancelar" }));
    await user.click(
      await screen.findByRole("button", { name: "Sim, cancelar" }),
    );
    expect(contactImports.cancel).toHaveBeenCalledWith("imp1");
    expect(await card.findByText("Importação cancelada")).toBeInTheDocument();
  });

  it("a completed import leaves by itself", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    contactImports.active
      .mockResolvedValueOnce(makeContactImport({ status: "PROCESSING" }))
      .mockResolvedValue(null);
    contactImports.get.mockResolvedValue(
      makeContactImport({ status: "COMPLETED" }),
    );
    const live = render();
    await widget();
    await live.resync();
    expect(await screen.findByText("Import concluído")).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(CONTACT_IMPORT_HIDE_MS);
    });
    await waitFor(() =>
      expect(
        screen.queryByRole("region", { name: "Importação de contatos" }),
      ).toBeNull(),
    );
  });

  it("a failure told by the live stream is read whole, for its reason", async () => {
    contactImports.active.mockResolvedValue(makeContactImport());
    contactImports.get.mockResolvedValue(
      makeContactImport({ status: "FAILED", errorCode: "CONTACT_IMPORT_EMPTY" }),
    );
    const live = render();
    const card = await widget();
    await live.emit({
      type: "contact_import.progress",
      deviceId: null,
      contactImport: {
        id: "imp1",
        status: "FAILED",
        totalRows: 10,
        processedRows: 4,
        counters: { created: 2, updated: 1, skipped: 1, failed: 0 },
      },
    });
    expect(
      await card.findByText("O arquivo não tinha linhas para importar."),
    ).toBeInTheDocument();
    expect(contactImports.get).toHaveBeenCalledWith("imp1");
  });

  it("keeps the import on screen when reading how it ended fails for a moment", async () => {
    contactImports.active
      .mockResolvedValueOnce(makeContactImport())
      .mockResolvedValue(null);
    contactImports.get.mockRejectedValue(
      new AppError("down", "INTERNAL_ERROR", 500),
    );
    const live = render();
    const card = await widget();
    await live.resync();
    await waitFor(() => expect(contactImports.get).toHaveBeenCalled());
    expect(card.getByText("Importando contatos")).toBeInTheDocument();
  });
});
