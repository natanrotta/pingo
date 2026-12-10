import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { UserAvatarGalleryModal } from "./UserAvatarGalleryModal";

const renderGallery = (selectedRef = "user-03") => {
  const onSelect = vi.fn();
  const onClose = vi.fn();
  renderWithProviders(
    <UserAvatarGalleryModal
      isOpen
      onClose={onClose}
      selectedRef={selectedRef}
      onSelect={onSelect}
    />,
  );
  return { onSelect, onClose };
};

describe("UserAvatarGalleryModal", () => {
  it("is Trocar avatar: the user's 45 avatars, with the current one marked", async () => {
    renderGallery();
    const dialog = await screen.findByRole("dialog", { name: "Trocar avatar" });
    expect(dialog).toHaveTextContent(
      "É como você aparece no painel, nas conversas e nos negócios.",
    );
    const options = screen.getAllByRole("button", { name: /^Avatar \d+$/ });
    expect(options).toHaveLength(45);
    expect(screen.getByRole("button", { name: "Avatar 3" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("shows the user's own pictures, never a contact's illustration", async () => {
    renderGallery();
    const option = await screen.findByRole("button", { name: "Avatar 12" });
    expect(option.querySelector('[data-cy="user-avatar"]')).toHaveAttribute(
      "data-avatar-ref",
      "user-12",
    );
    expect(option.querySelector("img")?.getAttribute("src")).toContain(
      "user-12",
    );
    expect(document.querySelector('img[src*="avatar-"]')).toBeNull();
  });

  it("picks another one and closes; picking the current one only closes", async () => {
    const { onSelect, onClose } = renderGallery();
    await userEvent.click(
      await screen.findByRole("button", { name: "Avatar 10" }),
    );
    expect(onSelect).toHaveBeenCalledWith("user-10");
    expect(onClose).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: "Avatar 3" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
