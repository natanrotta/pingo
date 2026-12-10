import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient } from "@tanstack/react-query";
import { AppError } from "@/core/errors/AppError";
import { queryKeys } from "@/core/query/queryKeys";
import type { AuthUser } from "@/modules/auth";
import { renderWithProviders } from "@/test/render";

const auth = vi.hoisted(() => ({
  updateProfile: vi.fn(),
  requestPasswordReset: vi.fn(),
}));
vi.mock("@/modules/auth/presentation/context/useAuth", () => ({
  useAuth: () => auth,
}));

const notify = vi.hoisted(() => ({ showSuccess: vi.fn(), showError: vi.fn() }));
vi.mock("@/shared/hooks/useNotify", () => ({
  useNotify: () => ({
    ...notify,
    showInfo: vi.fn(),
    showWarning: vi.fn(),
  }),
}));

const { ProfilePanel } = await import("./ProfilePanel");

const USER: AuthUser = {
  id: "u1",
  name: "Ana Teste",
  email: "ana@teste.com",
  emailVerified: true,
  hasPassword: true,
  avatarRef: "user-03",
  language: "pt-BR",
};

const changeButton = () =>
  screen.getByRole("button", { name: "Trocar avatar" });
const illustration = () =>
  document.querySelector('[data-cy="user-avatar"][data-avatar-ref]');

beforeEach(() => {
  vi.clearAllMocks();
  auth.updateProfile.mockResolvedValue(undefined);
});

describe("ProfilePanel", () => {
  it("shows the e-mail read-only, with a copy button", () => {
    renderWithProviders(<ProfilePanel user={USER} />);

    expect(screen.getAllByText("ana@teste.com").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("button", { name: "Copiar e-mail" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("textbox", { name: "E-mail" }),
    ).not.toBeInTheDocument();
  });

  it("saves a changed name with Salvar, which is off while nothing changed", async () => {
    renderWithProviders(<ProfilePanel user={USER} />);
    const save = screen.getByRole("button", { name: "Salvar" });
    expect(save).toBeDisabled();

    const name = screen.getByRole("textbox", { name: "Nome" });
    await userEvent.clear(name);
    await userEvent.type(name, "  Ana Souza ");
    await userEvent.click(save);

    await waitFor(() =>
      expect(auth.updateProfile).toHaveBeenCalledWith({ name: "Ana Souza" }),
    );
    expect(notify.showSuccess).toHaveBeenCalledWith("Nome salvo");
  });

  it("does not save an empty name and says why", async () => {
    renderWithProviders(<ProfilePanel user={USER} />);

    await userEvent.clear(screen.getByRole("textbox", { name: "Nome" }));

    expect(screen.getByText("Informe seu nome.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled();
  });

  it("shows the user's illustration, with no photo and no upload", () => {
    renderWithProviders(<ProfilePanel user={USER} />);

    expect(illustration()?.getAttribute("data-avatar-ref")).toContain(
      "user-03",
    );
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it("opens the gallery as Trocar avatar, with the current one marked", async () => {
    renderWithProviders(<ProfilePanel user={USER} />);

    await userEvent.click(changeButton());

    const dialog = await screen.findByRole("dialog", { name: "Trocar avatar" });
    expect(
      within(dialog).getAllByRole("button", { name: /^Avatar \d+$/ }),
    ).toHaveLength(45);
    expect(
      within(dialog).getByRole("button", { name: "Avatar 3" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      within(dialog).getByRole("button", { name: "Avatar 4" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("saves a picked illustration at once, without Salvar, and closes", async () => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    renderWithProviders(<ProfilePanel user={USER} />, { queryClient });

    await userEvent.click(changeButton());
    await userEvent.click(
      await screen.findByRole("button", { name: "Avatar 10" }),
    );

    await waitFor(() =>
      expect(auth.updateProfile).toHaveBeenCalledWith({
        avatarRef: "user-10",
      }),
    );
    expect(auth.updateProfile).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    // The chats and the deals with the user carry a copy of the illustration.
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: queryKeys.pipeline.all,
      }),
    );
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: queryKeys.conversations.all,
    });
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled();
  });

  it("saves nothing when the current illustration is picked again", async () => {
    renderWithProviders(<ProfilePanel user={USER} />);

    await userEvent.click(changeButton());
    await userEvent.click(
      await screen.findByRole("button", { name: "Avatar 3" }),
    );

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(auth.updateProfile).not.toHaveBeenCalled();
  });

  it("says so when the illustration cannot be saved, and keeps the old one", async () => {
    const error = new AppError("boom", "INTERNAL_SERVER_ERROR", 500);
    auth.updateProfile.mockRejectedValue(error);
    renderWithProviders(<ProfilePanel user={USER} />);

    await userEvent.click(changeButton());
    await userEvent.click(
      await screen.findByRole("button", { name: "Avatar 10" }),
    );

    await waitFor(() =>
      expect(notify.showError).toHaveBeenCalledWith(
        error,
        "Não foi possível trocar o avatar.",
      ),
    );
    expect(illustration()?.getAttribute("data-avatar-ref")).toContain(
      "user-03",
    );
  });

  it("keeps the button in place, never disabled, while an illustration saves", async () => {
    let finish: () => void = () => {};
    auth.updateProfile.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    renderWithProviders(<ProfilePanel user={USER} />);
    const button = changeButton();

    await userEvent.click(button);
    await userEvent.click(
      await screen.findByRole("button", { name: "Avatar 10" }),
    );
    await waitFor(() => expect(button).toHaveAttribute("aria-busy", "true"));
    // Same node, never `disabled` (which would drop focus), so a keyboard
    // user stays where they were; a click while it saves opens nothing.
    expect(button).not.toBeDisabled();
    expect(button).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(button);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    finish();
    await waitFor(() => expect(button).toHaveAttribute("aria-busy", "false"));
    expect(changeButton()).toBe(button);
  });

  describe("the password", () => {
    it("e-mails a link to the user's address and says so", async () => {
      auth.requestPasswordReset.mockResolvedValue(undefined);
      renderWithProviders(<ProfilePanel user={USER} />);

      await userEvent.click(
        screen.getByRole("button", { name: "Alterar senha" }),
      );

      await waitFor(() =>
        expect(auth.requestPasswordReset).toHaveBeenCalledWith({
          email: "ana@teste.com",
        }),
      );
      expect(notify.showSuccess).toHaveBeenCalledWith(
        "Link enviado para ana@teste.com",
      );
    });

    it("reports a refusal, such as the rate limit, and lets the user try later", async () => {
      const limited = new AppError("Too many requests", "RATE_LIMITED", 429, {
        retryAfter: 600,
      });
      auth.requestPasswordReset.mockRejectedValue(limited);
      renderWithProviders(<ProfilePanel user={USER} />);

      await userEvent.click(
        screen.getByRole("button", { name: "Alterar senha" }),
      );

      await waitFor(() =>
        expect(notify.showError).toHaveBeenCalledWith(
          limited,
          "Não foi possível enviar o link. Tente de novo em instantes.",
        ),
      );
      expect(notify.showSuccess).not.toHaveBeenCalled();
      expect(
        screen.getByRole("button", { name: "Alterar senha" }),
      ).toBeEnabled();
    });

    it("tells a Google-only account it has no password, with no button", () => {
      renderWithProviders(
        <ProfilePanel user={{ ...USER, hasPassword: false }} />,
      );

      expect(screen.getByText(/Você entra com o Google/)).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Alterar senha" }),
      ).not.toBeInTheDocument();
    });
  });
});
