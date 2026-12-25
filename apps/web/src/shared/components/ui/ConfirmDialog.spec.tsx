import { expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { ConfirmDialog } from "./ConfirmDialog";

it("waits for the text, whatever its case, and forgets it when it closes", async () => {
  const onConfirm = vi.fn();
  const dialog = (isOpen: boolean) => (
    <ConfirmDialog
      isOpen={isOpen}
      onClose={vi.fn()}
      onConfirm={onConfirm}
      confirmLabel="Excluir"
      typeToConfirm="Dados da  Empresa"
    />
  );
  const { rerender } = renderWithProviders(dialog(true));
  const button = await screen.findByRole("button", { name: "Excluir" });
  expect(button).toBeDisabled();
  await userEvent.type(screen.getByRole("textbox"), " dados da empresa ");
  await userEvent.click(button);
  expect(onConfirm).toHaveBeenCalledOnce();
  rerender(dialog(false));
  rerender(dialog(true));
  expect(await screen.findByRole("textbox")).toHaveValue("");
});
