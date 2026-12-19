import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { AppModal } from "@/shared/components/ui/AppModal";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";

/**
 * AppModal moved from v2 `Modal` to v3 `Dialog`. Its public props are the
 * contract every call site depends on, so they are what this spec pins —
 * not the markup underneath.
 */
describe("AppModal", () => {
  it("focuses the first editable input and saves once on Enter", async () => {
    const save = vi.fn();
    renderWithProviders(
      <AppModal
        isOpen
        onClose={vi.fn()}
        title="Novo"
        primaryActionLabel="Salvar"
        onPrimaryAction={save}
        submitOnEnter
      >
        <input disabled />
        <input readOnly />
        {/* jsdom has no layout. The dialog checks visibility before focusing. */}
        <input
          aria-label="Nome"
          ref={(input) => {
            if (input) Object.defineProperty(input, "offsetWidth", { value: 150 });
          }}
        />
        <input aria-label="Busca" data-search-input="" />
        <textarea aria-label="Notas" />
      </AppModal>,
    );
    await waitFor(() => expect(screen.getByLabelText("Nome")).toHaveFocus());
    await userEvent.keyboard("Ana{Enter}");
    expect(save).toHaveBeenCalledTimes(1);
    await userEvent.type(screen.getByLabelText("Busca"), "Ana{Enter}");
    await userEvent.type(screen.getByLabelText("Notas"), "Olá{Enter}");
    expect(screen.getByLabelText("Notas")).toHaveValue("Olá\n");
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("does not bypass disabled actions on Enter", async () => {
    const save = vi.fn();
    renderWithProviders(
      <AppModal
        isOpen
        onClose={vi.fn()}
        title="Novo"
        primaryActionLabel="Salvar"
        onPrimaryAction={save}
        submitOnEnter
        isPrimaryDisabled
      >
        <input aria-label="Nome" />
      </AppModal>,
    );
    await userEvent.type(await screen.findByLabelText("Nome"), "Ana{Enter}");
    expect(save).not.toHaveBeenCalled();
  });

  it("renders the title and body only while open", async () => {
    const { rerender } = renderWithProviders(
      <AppModal isOpen={false} onClose={vi.fn()} title="Novo dispositivo">
        <p>corpo</p>
      </AppModal>,
    );
    expect(screen.queryByText("Novo dispositivo")).not.toBeInTheDocument();

    rerender(
      <AppModal isOpen onClose={vi.fn()} title="Novo dispositivo">
        <p>corpo</p>
      </AppModal>,
    );
    // The dialog portals in through zag's presence machine, so it lands on a
    // later tick than the rerender.
    expect(await screen.findByText("Novo dispositivo")).toBeInTheDocument();
    expect(screen.getByText("corpo")).toBeInTheDocument();
  });

  it("can show a glyph before the title and drop the footer", async () => {
    renderWithProviders(
      <AppModal
        isOpen
        onClose={vi.fn()}
        title="Novo dispositivo"
        titleIcon={<span data-testid="glyph" />}
        hideFooter
      >
        <p>corpo</p>
      </AppModal>,
    );
    expect(await screen.findByTestId("glyph")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /cancelar/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fechar" })).toBeInTheDocument();
  });

  it("shows a state after the title and the subject's actions in the header", async () => {
    const onPause = vi.fn();
    renderWithProviders(
      <AppModal
        isOpen
        onClose={vi.fn()}
        title="Campanha"
        titleAfter={<span>Enviando</span>}
        headerActions={<button onClick={onPause}>Pausar</button>}
        hideFooter
      >
        <p>corpo</p>
      </AppModal>,
    );
    expect(await screen.findByText("Enviando")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Pausar" }));
    expect(onPause).toHaveBeenCalledTimes(1);
  });

  it("when not dismissible, ignores Esc and closes only from its buttons", async () => {
    const onClose = vi.fn();
    renderWithProviders(
      <AppModal isOpen onClose={onClose} title="Segredo" isDismissible={false}>
        <p>corpo</p>
      </AppModal>,
    );
    await screen.findByText("corpo");
    await userEvent.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("routes the footer cancel button to onClose", async () => {
    const onClose = vi.fn();
    renderWithProviders(
      <AppModal isOpen onClose={onClose} title="Título">
        <p>corpo</p>
      </AppModal>,
    );

    await userEvent.click(screen.getByRole("button", { name: /cancelar/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("fires the primary action when it is enabled", async () => {
    const onPrimaryAction = vi.fn();
    renderWithProviders(
      <AppModal
        isOpen
        onClose={vi.fn()}
        title="Título"
        primaryActionLabel="Salvar"
        onPrimaryAction={onPrimaryAction}
      >
        <p>corpo</p>
      </AppModal>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(onPrimaryAction).toHaveBeenCalledTimes(1);
  });

  it("does not fire the primary action while it is disabled", async () => {
    const onPrimaryAction = vi.fn();
    renderWithProviders(
      <AppModal
        isOpen
        onClose={vi.fn()}
        title="Título"
        primaryActionLabel="Salvar"
        onPrimaryAction={onPrimaryAction}
        isPrimaryDisabled
      >
        <p>corpo</p>
      </AppModal>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(onPrimaryAction).not.toHaveBeenCalled();
  });

  it("prefers onCancelAction over onClose when one is supplied", async () => {
    const onClose = vi.fn();
    const onCancelAction = vi.fn();
    renderWithProviders(
      <AppModal
        isOpen
        onClose={onClose}
        title="Título"
        onCancelAction={onCancelAction}
        cancelActionLabel="Descartar"
      >
        <p>corpo</p>
      </AppModal>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(onCancelAction).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("describes the dialog with the line under its title", async () => {
    renderWithProviders(
      <AppModal
        isOpen
        onClose={vi.fn()}
        title="Nova etiqueta"
        description="Um nome curto e uma cor."
      >
        <p>corpo</p>
      </AppModal>,
    );
    expect(
      await screen.findByRole("dialog", { name: "Nova etiqueta" }),
    ).toHaveAccessibleDescription("Um nome curto e uma cor.");
  });

  it("submits the form of its body from the primary button", async () => {
    const onSubmit = vi.fn((event: { preventDefault: () => void }) =>
      event.preventDefault(),
    );
    renderWithProviders(
      <AppModal
        isOpen
        onClose={vi.fn()}
        title="Título"
        primaryActionLabel="Criar"
        primaryActionFormId="the-form"
        primaryActionIcon={<span data-testid="plus" />}
      >
        <form id="the-form" onSubmit={onSubmit} />
      </AppModal>,
    );

    const create = await screen.findByRole("button", { name: "Criar" });
    expect(create).toContainElement(screen.getByTestId("plus"));
    await userEvent.click(create);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

/**
 * v3 folded AlertDialog into Dialog, so the "focus the safe button, not the
 * destructive one" behaviour moved from `leastDestructiveRef` to
 * `initialFocusEl`. That swap is the one semantic change in this component.
 */
describe("ConfirmDialog", () => {
  it("never puts initial focus on the destructive action", async () => {
    // The invariant that matters: a stray Enter right after the dialog opens
    // must not confirm a destructive action. `initialFocusEl` aims focus at
    // Cancel; jsdom does not reproduce zag's focus management faithfully enough
    // to assert *that*, so this pins the safety property instead — focus is
    // anywhere but the destructive button.
    const { rerender } = renderWithProviders(
      <ConfirmDialog
        isOpen={false}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
      />,
    );
    rerender(
      <ConfirmDialog
        isOpen
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
      />,
    );

    const confirm = await screen.findByRole("button", { name: "Excluir" });
    await waitFor(() => expect(confirm).not.toHaveFocus());
  });

  it("fires onConfirm from the destructive action", async () => {
    const onConfirm = vi.fn();
    renderWithProviders(
      <ConfirmDialog
        isOpen
        onClose={vi.fn()}
        onConfirm={onConfirm}
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "Excluir" }),
    );
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("keeps each size between a least and a most height, the body scrolling past it", async () => {
    renderWithProviders(
      <AppModal isOpen onClose={vi.fn()} title="Nova campanha" size="xl">
        <p>corpo</p>
      </AppModal>,
    );
    const content = await screen.findByRole("dialog");
    const css = injectedCssFor(content).replace(/\s+/g, "");
    expect(css).toContain("min-height:min(560px,min(760px,calc(100dvh-4rem)))");
    expect(css).toContain("max-height:min(760px,calc(100dvh-4rem))");
    expect(
      injectedCssFor(screen.getByText("corpo").parentElement as HTMLElement),
    ).toContain("overflow-y:auto");
  });

  // The button recipe's `solid` variant ignores `colorPalette`, so the
  // destructive CTA once rendered brand green. jsdom resolves no computed
  // colors, so these read the rules emotion injected for the button's class.
  it("paints the destructive action with the recipe's danger variant", async () => {
    renderWithProviders(
      <ConfirmDialog
        isOpen
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        confirmLabel="Excluir"
      />,
    );

    const css = injectedCssFor(
      await screen.findByRole("button", { name: "Excluir" }),
    );
    expect(css).toContain("background:var(--chakra-colors-status-error-solid)");
    expect(css).not.toContain("background:var(--chakra-colors-bg-brand-solid)");
  });

  it("keeps the brand solid variant when the action is not destructive", async () => {
    renderWithProviders(
      <ConfirmDialog
        isOpen
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        confirmLabel="Confirmar"
        isDanger={false}
      />,
    );

    const css = injectedCssFor(
      await screen.findByRole("button", { name: "Confirmar" }),
    );
    expect(css).toContain("background:var(--chakra-colors-bg-brand-solid)");
    expect(css).not.toContain("background:var(--chakra-colors-status-error-");
  });
});

function injectedCssFor(element: HTMLElement): string {
  const className = [...element.classList].find((c) => c.startsWith("css-"));
  if (!className) throw new Error("element has no emotion class");
  const stylesheet = [...document.querySelectorAll("style")]
    .map((style) => style.textContent ?? "")
    .join("\n");
  const rule = new RegExp(`\\.${className}(?![\\w-])[^{]*\\{([^}]*)\\}`, "g");
  return [...stylesheet.matchAll(rule)].map(([, body]) => body).join(";");
}
