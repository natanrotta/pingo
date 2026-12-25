import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PipelineDetail } from "@/modules/pipeline/domain/entities/Pipeline";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  pipeline: { savePipelineStages: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { StagesEditorModal } = await import("./StagesEditorModal");
const { pipeline } = repositories;

const detail: PipelineDetail = {
  pipeline: {
    id: "p1",
    groupId: "g1",
    name: "Inbound",
    position: 0,
    stalledDays: null,
  },
  group: {
    id: "g1",
    name: "Geral",
    color: "gray",
    emoji: "🚀",
    isDefault: true,
    position: 0,
  },
  stages: [
    {
      id: "s0",
      pipelineId: "p1",
      name: "Base",
      color: "gray",
      kind: "ENTRY",
      position: 0,
      dealCount: 1,
    },
    {
      id: "s1",
      pipelineId: "p1",
      name: "Contato",
      color: "blue",
      kind: "CUSTOM",
      position: 1,
      dealCount: 3,
    },
    {
      id: "s2",
      pipelineId: "p1",
      name: "Proposta",
      color: "pink",
      kind: "CUSTOM",
      position: 2,
      dealCount: 0,
    },
    {
      id: "s3",
      pipelineId: "p1",
      name: "Concluído",
      color: "green",
      kind: "EXIT",
      position: 3,
      dealCount: 0,
    },
  ],
};

const editors = () =>
  Array.from(
    document.querySelectorAll<HTMLElement>('[data-cy="pipeline-stage-editor"]'),
  );

beforeEach(() => {
  vi.resetAllMocks();
  pipeline.savePipelineStages.mockResolvedValue(detail);
});

describe("StagesEditorModal", () => {
  it("shows Base and Concluído fixed, and saves the stages moved, renamed and added", async () => {
    const onClose = vi.fn();
    renderWithProviders(
      <StagesEditorModal isOpen onClose={onClose} detail={detail} />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Editar etapas" });
    expect(within(dialog).getByText("Entrada · fixa")).toBeInTheDocument();
    expect(within(dialog).getByText("Saída · fixa")).toBeInTheDocument();
    expect(
      within(dialog).getByText("4 etapas · 2 fixas · 2 personalizáveis"),
    ).toBeInTheDocument();

    await userEvent.click(
      within(dialog).getByRole("button", {
        name: "Mover Contato para a direita",
      }),
    );
    const name = within(editors()[0]!).getByLabelText("Nome");
    await userEvent.clear(name);
    await userEvent.type(name, "Proposta enviada");
    await userEvent.click(
      within(dialog)
        .getAllByRole("button", { name: "Adicionar etapa aqui" })
        .slice(-1)[0]!,
    );
    expect(
      within(dialog).getByText("5 etapas · 2 fixas · 3 personalizáveis"),
    ).toBeInTheDocument();

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Salvar etapas" }),
    );
    expect(pipeline.savePipelineStages).toHaveBeenCalledWith("p1", {
      stages: [
        { id: "s2", name: "Proposta enviada", color: "pink" },
        { id: "s1", name: "Contato", color: "blue" },
        { name: "Nova etapa", color: "blue" },
      ],
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("asks before deleting a stage with deals, saying they go to Base", async () => {
    renderWithProviders(
      <StagesEditorModal isOpen onClose={vi.fn()} detail={detail} />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Editar etapas" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Excluir Proposta" }),
    );
    expect(editors()).toHaveLength(1);

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Excluir Contato" }),
    );
    const confirm = await screen.findByRole("alertdialog", {
      name: "Excluir a etapa Contato?",
    });
    expect(confirm).toHaveTextContent(
      "Os 3 negócios dela voltam para Base quando você salvar.",
    );
    await userEvent.click(
      within(confirm).getByRole("button", { name: "Excluir etapa" }),
    );
    expect(editors()).toHaveLength(0);

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Salvar etapas" }),
    );
    expect(pipeline.savePipelineStages).toHaveBeenCalledWith("p1", {
      stages: [],
    });
  });

  it("does not save a stage with no name", async () => {
    renderWithProviders(
      <StagesEditorModal isOpen onClose={vi.fn()} detail={detail} />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Editar etapas" });
    await userEvent.clear(within(editors()[0]!).getByLabelText("Nome"));
    expect(
      within(dialog).getByRole("button", { name: "Salvar etapas" }),
    ).toBeDisabled();
  });

  it("closes at once when nothing changed, and asks first when something did", async () => {
    const onClose = vi.fn();
    renderWithProviders(
      <StagesEditorModal isOpen onClose={onClose} detail={detail} />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Editar etapas" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cancelar" }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Excluir Proposta" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cancelar" }),
    );
    const confirm = await screen.findByRole("alertdialog", {
      name: "Descartar as alterações?",
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    const discard = within(confirm).getByRole("button", { name: "Descartar" });
    await waitFor(() =>
      expect(getComputedStyle(discard).pointerEvents).not.toBe("none"),
    );
    await userEvent.click(discard);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
