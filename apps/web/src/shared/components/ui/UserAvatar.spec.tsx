import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { UserAvatar } from "./UserAvatar";

const avatar = () => document.querySelector('[data-cy="user-avatar"]')!;

describe("UserAvatar", () => {
  it("shows the picture of the ref, named when a name is given", () => {
    renderWithProviders(<UserAvatar avatarRef="user-05" name="Natan" />);

    expect(screen.getByRole("img", { name: "Natan" })).toBe(avatar());
    expect(avatar()).toHaveAttribute("data-avatar-ref", "user-05");
    const picture = avatar().querySelector("img")!;
    expect(picture.getAttribute("src")).toContain("user-05");
    // The name is on the wrapper: the file itself is decoration.
    expect(picture).toHaveAttribute("alt", "");
    expect(picture).toHaveAttribute("loading", "lazy");
  });

  it("is decoration without a name", () => {
    renderWithProviders(<UserAvatar avatarRef="user-45" />);
    expect(avatar()).toHaveAttribute("aria-hidden", "true");
  });

  it.each([undefined, null, "avatar-05", "user-46"])(
    "falls back to a person on a circle for %j",
    (avatarRef) => {
      renderWithProviders(<UserAvatar avatarRef={avatarRef} />);
      expect(avatar()).not.toHaveAttribute("data-avatar-ref");
      expect(avatar().querySelector("img")).toBeNull();
      expect(avatar().querySelector("svg")).not.toBeNull();
    },
  );
});
