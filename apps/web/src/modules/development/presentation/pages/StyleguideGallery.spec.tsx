import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { BUBBLE_SAMPLES } from "@/shared/components/chat/bubbleSamples.catalog";

// The language switch saves the choice on the signed-in user.
vi.mock("@/modules/auth/presentation/context/useAuth", () => ({
  useAuth: () => ({ user: null, updateProfile: vi.fn() }),
}));

const { StyleguideGallery } = await import("./StyleguideGallery");

function section(id: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    `[data-cy="styleguide-${id}"]`,
  );
  if (!element) throw new Error(`No styleguide section "${id}"`);
  return element;
}

describe("StyleguideGallery", () => {
  it("demonstrates a partial failure followed by a windowed table", async () => {
    renderWithProviders(<StyleguideGallery />);
    const table = within(section("components")).getByRole("table", {
      name: "Dispositivos",
    });
    const retry = within(table).getByRole("button", {
      name: "Tentar novamente",
    });
    retry.focus();
    await userEvent.keyboard("{Enter}");
    expect(table).toHaveAttribute("aria-rowcount", "154");
    expect(retry).not.toBeInTheDocument();
  });

  it("renders every section", () => {
    renderWithProviders(<StyleguideGallery />);

    for (const id of [
      "typography",
      "colors",
      "shadows",
      "buttons",
      "badges",
      "fields",
      "cards",
      "states",
      "controls",
      "motion",
      "components",
      "agents",
      "overlays",
      "bubbles",
    ]) {
      expect(section(id)).toBeInTheDocument();
    }
  });

  it("lists the chat tokens with the others", () => {
    renderWithProviders(<StyleguideGallery />);

    expect(within(section("colors")).getByText("chat.out")).toBeInTheDocument();
    expect(
      within(section("colors")).getByText("status.warning.fg"),
    ).toBeInTheDocument();
  });

  it("draws the agents' pieces: avatars, the assignee menu, the banner and the menu's count", () => {
    renderWithProviders(<StyleguideGallery />);
    const agents = within(section("agents"));

    for (const name of [
      "Agente 0",
      "Agente 8",
      "Follow-up",
      "Você",
      "Ninguém",
    ]) {
      expect(agents.getByRole("img", { name })).toBeInTheDocument();
    }
    for (const id of ["compact", "field", "busy"]) {
      expect(
        section("agents").querySelector(
          `[data-cy="styleguide-assignee-${id}"]`,
        ),
      ).not.toBeNull();
    }
    expect(agents.getByText("SDR Bot cuida deste negócio")).toBeInTheDocument();
    expect(agents.getByRole("button", { name: "Assumir agora" })).toBeEnabled();
    expect(
      [...section("agents").querySelectorAll('[data-cy="nav-count"]')].map(
        (node) => node.textContent,
      ),
    ).toEqual(["1", "12", "99+"]);
  });

  it("draws every bubble specimen in both themes", () => {
    renderWithProviders(<StyleguideGallery />);

    for (const appearance of ["light", "dark"]) {
      const wall = document.querySelector<HTMLElement>(
        `[data-cy="bubble-wall-${appearance}"]`,
      );
      expect(wall).not.toBeNull();
      const drawn = [...wall!.querySelectorAll("[data-sample]")].map((node) =>
        node.getAttribute("data-sample"),
      );
      expect(drawn).toEqual(BUBBLE_SAMPLES.map((sample) => sample.id));
    }
    expect(screen.getAllByText("GIF").length).toBeGreaterThan(0);
  });

  it("draws the actions of a message (an Instagram comment's too), the picker and the reply chip in both themes", () => {
    renderWithProviders(<StyleguideGallery />);

    for (const appearance of ["light", "dark"]) {
      const wall = document.querySelector<HTMLElement>(
        `[data-cy="actions-wall-${appearance}"]`,
      );
      expect(wall).not.toBeNull();
      // Theirs, ours, and an Instagram comment's (with its own menu items).
      expect(
        within(wall!).getAllByRole("toolbar", { name: "Ações da mensagem" }),
      ).toHaveLength(3);
      expect(
        within(wall!).getByRole("toolbar", { name: "Reações" }),
      ).toBeInTheDocument();
      expect(
        within(wall!).getAllByRole("button", { name: "Cancelar resposta" }),
      ).toHaveLength(2);
    }
  });
});
