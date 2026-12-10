import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { AgentBanner } from "./AgentBanner";

const AGENT = { name: "Atendimento", color: 3 };

describe("AgentBanner", () => {
  it("says who holds it and runs its one action", async () => {
    const onAction = vi.fn();
    renderWithProviders(
      <AgentBanner
        agent={AGENT}
        title="Atendimento cuida deste negócio"
        description="O que pede aprovação vai para você."
        actionLabel="Assumir"
        onAction={onAction}
      />,
    );

    expect(
      screen.getByText("Atendimento cuida deste negócio"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("O que pede aprovação vai para você."),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Assumir" }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("never submits the form it sits in, and holds the action while it is saved", () => {
    renderWithProviders(
      <AgentBanner
        agent={AGENT}
        title="Atendimento cuida deste negócio"
        actionLabel="Assumir"
        onAction={vi.fn()}
        isBusy
        variant="card"
        actionDataCy="take-over"
      />,
    );

    const button = document.querySelector<HTMLButtonElement>(
      '[data-cy="take-over"]',
    );
    expect(button).toHaveAttribute("type", "button");
    expect(button).toBeDisabled();
  });
});
