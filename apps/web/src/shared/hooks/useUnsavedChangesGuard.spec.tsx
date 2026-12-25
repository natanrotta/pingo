import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, Route, Routes } from "react-router-dom";
import { renderWithProviders } from "@/test/render";
import {
  confirmLeaving,
  useUnsavedChangesGuard,
} from "./useUnsavedChangesGuard";

function Form({ isDirty }: { isDirty: boolean }) {
  useUnsavedChangesGuard(isDirty);
  return <Link to="/other">Sair</Link>;
}
const open = (isDirty: boolean) =>
  renderWithProviders(
    <Routes>
      <Route path="/" element={<Form isDirty={isDirty} />} />
      <Route path="/other" element={<p>Outra página</p>} />
    </Routes>,
  );

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useUnsavedChangesGuard", () => {
  it("asks before a link leaves unsaved changes, and stays on a no", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false);
    open(true);
    await userEvent.click(screen.getByRole("link", { name: "Sair" }));
    expect(confirm).toHaveBeenCalledWith(
      "Você tem alterações não salvas. Deseja sair mesmo assim?",
    );
    expect(screen.getByRole("link", { name: "Sair" })).toBeInTheDocument();

    confirm.mockReturnValueOnce(true);
    await userEvent.click(screen.getByRole("link", { name: "Sair" }));
    expect(screen.getByText("Outra página")).toBeInTheDocument();
  });

  it("lets go when there is nothing to lose", async () => {
    const confirm = vi.spyOn(window, "confirm");
    open(false);
    await userEvent.click(screen.getByRole("link", { name: "Sair" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByText("Outra página")).toBeInTheDocument();
  });

  describe("Back", () => {
    const goBack = async () => {
      const popped = new Promise((resolve) =>
        window.addEventListener("popstate", resolve, {
          once: true,
          capture: true,
        }),
      );
      window.history.back();
      await popped;
    };

    beforeEach(() => {
      window.history.replaceState({ page: "before" }, "");
      window.history.pushState({ page: "form" }, "");
    });

    it("stays on a no, and really leaves on a yes", async () => {
      const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false);
      open(true);
      await goBack();
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(window.history.state).toMatchObject({ page: "form" });

      confirm.mockReturnValueOnce(true);
      await goBack();
      await waitFor(() =>
        expect(window.history.state).toEqual({ page: "before" }),
      );
      expect(confirm).toHaveBeenCalledTimes(2);
    });

    it("leaves at once after a save, however often it was unsaved", async () => {
      const confirm = vi.spyOn(window, "confirm");
      const { rerender } = open(true);
      for (const isDirty of [false, true, false])
        rerender(<Form isDirty={isDirty} />);
      await goBack();
      await waitFor(() =>
        expect(window.history.state).toEqual({ page: "before" }),
      );
      expect(confirm).not.toHaveBeenCalled();
    });
  });

  it("answers for what leaves without a link", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { unmount } = open(true);
    expect(confirmLeaving()).toBe(false);
    unmount();
    expect(confirmLeaving()).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
  });
});
