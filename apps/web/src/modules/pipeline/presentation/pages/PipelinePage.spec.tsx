import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router-dom";
import { AppError } from "@/core/errors/AppError";
import type { PipelineGroup } from "@/modules/pipeline/domain/entities/Pipeline";
import { STORAGE_KEYS } from "@/shared/constants/storageKeys";
import { renderWithProviders } from "@/test/render";

const session = vi.hoisted(() => ({ role: "ADMIN" }));
vi.mock("@/modules/auth/presentation/context/useAuth", () => ({
  useAuth: () => ({
    user: { active: { role: session.role, features: ["PIPELINE"] } },
  }),
}));
const repositories = vi.hoisted(() => ({
  customFields: { listTemplates: vi.fn() },
  pipeline: {
    listGroups: vi.fn(),
    getPipeline: vi.fn(),
    deleteGroup: vi.fn(),
    deletePipeline: vi.fn(),
    createPipeline: vi.fn(),
    getBoard: vi.fn(),
    listDeals: vi.fn(),
    listWebhooks: vi.fn(),
    setStalledDays: vi.fn(),
  },
  tags: { list: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { PipelinePage } = await import("./PipelinePage");
const { pipeline, tags } = repositories;

const geral: PipelineGroup = { id: "g1", name: "Geral", color: "gray", emoji: "🚀", isDefault: true, position: 0 };
const marketing: PipelineGroup = { id: "g2", name: "Marketing", color: "pink", emoji: "📣", isDefault: false, position: 1 };
const summary = (id: string, name: string, groupId: string, dealCount = 0) => ({
  id, name, groupId, position: 0, stalledDays: null, dealCount, stageCount: 2,
});
const detailOf = (id: string, name: string, group = geral) => ({
  pipeline: { id, groupId: group.id, name, position: 0, stalledDays: null },
  group,
  stages: [
    { id: `${id}-s0`, pipelineId: id, name: "Base", color: "gray", kind: "ENTRY", position: 0, dealCount: 0 },
    { id: `${id}-s1`, pipelineId: id, name: "Concluído", color: "green", kind: "EXIT", position: 1, dealCount: 0 },
  ],
});

function Location() {
  return <span data-testid="location">{useLocation().pathname}</span>;
}

const render = (path: string) =>
  renderWithProviders(
    <>
      <Routes>
        <Route path="/pipeline/:pipelineId?" element={<PipelinePage />} />
      </Routes>
      <Location />
    </>,
    { initialEntries: [path] },
  );

const cy = (id: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(`[data-cy="${id}"]`);
  if (!element) throw new Error(`No [data-cy="${id}"]`);
  return element;
};
const allCy = (id: string): HTMLElement[] =>
  Array.from(document.querySelectorAll<HTMLElement>(`[data-cy="${id}"]`));
const findCy = (id: string) => waitFor(() => cy(id));
const findAllCy = (id: string) =>
  waitFor(() => {
    const found = allCy(id);
    if (found.length === 0) throw new Error(`No [data-cy="${id}"]`);
    return found;
  });

beforeEach(() => {
  vi.resetAllMocks();
  session.role = "ADMIN";
  repositories.customFields.listTemplates.mockResolvedValue([]);
  localStorage.clear();
  pipeline.listGroups.mockResolvedValue([
    { ...geral, pipelines: [summary("p1", "Inbound", "g1", 3)] },
    { ...marketing, pipelines: [summary("p2", "Eventos", "g2")] },
  ]);
  tags.list.mockResolvedValue([]);
  pipeline.getBoard.mockResolvedValue({ stages: [], total: 0, open: 0, won: 0, lost: 0 });
  pipeline.listDeals.mockResolvedValue({ deals: [], nextCursor: null });
  pipeline.listWebhooks.mockResolvedValue([]);
  pipeline.getPipeline.mockImplementation((id: string) =>
    Promise.resolve(id === "p2" ? detailOf("p2", "Eventos", marketing) : detailOf("p1", "Inbound")),
  );
});

describe("PipelinePage", () => {
  it("opens the origin opened last, and its stages", async () => {
    localStorage.setItem(STORAGE_KEYS.lastPipeline, "p2");
    render("/pipeline");
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/pipeline/p2"));
    expect(
      await screen.findByRole("button", { name: "Origem: Marketing › Eventos" }),
    ).toBeInTheDocument();
    const stages = await findAllCy("pipeline-stage");
    expect(stages.map((stage) => stage.getAttribute("aria-label"))).toEqual(["Base", "Concluído"]);
  });

  it("opens the first origin when none was opened, and remembers it", async () => {
    render("/pipeline");
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/pipeline/p1"));
    await screen.findByRole("button", { name: "Origem: Geral › Inbound" });
    await waitFor(()=>expect(localStorage.getItem(STORAGE_KEYS.lastPipeline)).toBe("p1"));
  });

  it("asks for the first origin when there is none", async () => {
    pipeline.listGroups.mockResolvedValue([{ ...geral, pipelines: [] }]);
    render("/pipeline");
    expect(await screen.findByText("Crie sua primeira origem")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Criar origem" }));
    expect(await screen.findByRole("dialog", { name: "Nova origem" })).toBeInTheDocument();
  });

  it("leaves an origin that is gone for another one", async () => {
    localStorage.setItem(STORAGE_KEYS.lastPipeline, "gone");
    pipeline.getPipeline.mockImplementation((id: string) =>
      id === "gone"
        ? Promise.reject(new AppError("Not found", "PIPELINE_NOT_FOUND", 404))
        : Promise.resolve(detailOf("p1", "Inbound")),
    );
    render("/pipeline/gone");
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/pipeline/p1"));
  });

  it("switches origin from the selector, by group, with counts and a check", async () => {
    render("/pipeline/p1");
    await userEvent.click(await findCy("pipeline-origin-switcher"));
    const options = await findAllCy("pipeline-origin-option");
    expect(options[0]).toHaveTextContent("Inbound3 negócios");
    expect(options[0]).toHaveAttribute("aria-current", "true");
    expect(screen.queryByRole("button", { name: "Excluir o grupo Geral" })).not.toBeInTheDocument();
    await userEvent.click(options[1]!);
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/pipeline/p2"));
  });

  it("deletes an origin from the selector, after a confirmation", async () => {
    pipeline.deletePipeline.mockResolvedValue(undefined);
    render("/pipeline/p1");
    await userEvent.click(await findCy("pipeline-origin-switcher"));
    await userEvent.click(await screen.findByRole("button", { name: "Excluir a origem Eventos" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Excluir a origem Eventos?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Excluir origem" }));
    await waitFor(() => expect(pipeline.deletePipeline).toHaveBeenCalledWith("p2"));
  });

  it("opens a new origin in the group on the board from the selector's foot", async () => {
    render("/pipeline/p2");
    await userEvent.click(await findCy("pipeline-origin-switcher"));
    await userEvent.click(await findCy("pipeline-new-origin"));
    const dialog = await screen.findByRole("dialog", { name: "Nova origem" });
    expect(within(dialog).getByRole("button", { name: "Criar em Marketing" })).toBeInTheDocument();
  });

  it("opens a new deal from the header", async () => {
    render("/pipeline/p1");
    await userEvent.click(await findCy("pipeline-add-deal"));
    expect(await screen.findByRole("dialog", { name: "Novo negócio" })).toBeInTheDocument();
  });

  it("opens the import from the header", async () => {
    render("/pipeline/p1");
    await userEvent.click(await findCy("pipeline-import"));
    expect(await screen.findByRole("dialog", { name: "Adicionar contatos a Inbound" })).toBeInTheDocument();
  });

  it("opens the stages and the webhooks from the gear of the toolbar", async () => {
    render("/pipeline/p1");
    await userEvent.click(await findCy("pipeline-settings"));
    expect(await screen.findByText("Esta pipeline")).toBeInTheDocument();
    await userEvent.click(await findCy("pipeline-settings-stages"));
    const stages = await screen.findByRole("dialog", { name: "Editar etapas" });
    await userEvent.click(within(stages).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Editar etapas" })).not.toBeInTheDocument());

    await userEvent.click(cy("pipeline-settings"));
    await userEvent.click(await findCy("pipeline-settings-webhooks"));
    expect(await screen.findByRole("dialog", { name: "Webhooks de entrada" })).toBeInTheDocument();
    await waitFor(() => expect(pipeline.listWebhooks).toHaveBeenCalledWith("p1", expect.anything()));
  });

  it("deletes a group after a confirmation that says its origins move", async () => {
    pipeline.deleteGroup.mockResolvedValue(undefined);
    render("/pipeline/p1");
    await userEvent.click(await findCy("pipeline-origin-switcher"));
    await userEvent.click(await screen.findByRole("button", { name: "Excluir o grupo Marketing" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Excluir o grupo Marketing?" });
    expect(dialog).toHaveTextContent("As origens dele vão para o grupo padrão.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Excluir grupo" }));
    await waitFor(() => expect(pipeline.deleteGroup).toHaveBeenCalledWith("g2"));
  });

  it("lets an ADMIN say after how many days a deal is stalled", async () => {
    pipeline.setStalledDays.mockResolvedValue({});
    render("/pipeline/p1");
    await userEvent.click(await findCy("pipeline-settings"));
    await userEvent.click(await findCy("pipeline-settings-stalled"));
    expect(
      await screen.findByRole("dialog", { name: "Negócios parados" }),
    ).toBeInTheDocument();
  });

  it("offers a member no setting of the stalled deals", async () => {
    session.role = "MEMBER";
    render("/pipeline/p1");
    await userEvent.click(await findCy("pipeline-settings"));
    await findCy("pipeline-settings-stages");
    expect(allCy("pipeline-settings-stalled")).toHaveLength(0);
  });
});
