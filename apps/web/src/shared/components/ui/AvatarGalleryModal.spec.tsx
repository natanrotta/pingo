import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { AvatarGalleryModal } from "./AvatarGalleryModal";

const renderGallery = (selectedRef = "avatar-03") => {
  const onSelect = vi.fn();
  const onClose = vi.fn();
  renderWithProviders(
    <AvatarGalleryModal
      isOpen
      onClose={onClose}
      selectedRef={selectedRef}
      onSelect={onSelect}
    />,
  );
  return { onSelect, onClose };
};

describe("AvatarGalleryModal", () => {
  it("lists the 32 illustrations and marks the current one", async () => {
    renderGallery();
    const options = await screen.findAllByRole("button", {
      name: /^Avatar \d+$/,
    });
    expect(options).toHaveLength(32);
    expect(screen.getByRole("button", { name: "Avatar 3" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("picks another one and closes", async () => {
    const { onSelect, onClose } = renderGallery();
    await userEvent.click(
      await screen.findByRole("button", { name: "Avatar 10" }),
    );
    expect(onSelect).toHaveBeenCalledWith("avatar-10");
    expect(onClose).toHaveBeenCalled();
  });

  it("only closes when the current one is picked", async () => {
    const { onSelect, onClose } = renderGallery();
    await userEvent.click(
      await screen.findByRole("button", { name: "Avatar 3" }),
    );
    expect(onSelect).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
