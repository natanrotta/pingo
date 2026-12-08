import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { UserAvatar } from "./UserAvatar";

const avatar = () => document.querySelector('[data-cy="user-avatar"]')!;

describe("UserAvatar", () => {
  it("draws a shape, a pattern clipped to it and two eyes", () => {
    renderWithProviders(<UserAvatar avatarRef="user-05" name="Natan" />);

    expect(screen.getByRole("img", { name: "Natan" })).toBe(avatar());
    expect(avatar().tagName.toLowerCase()).toBe("svg");
    const clip = avatar().querySelector("clipPath")!;
    expect(avatar().querySelectorAll("path")).toHaveLength(5);
    const pattern = avatar().querySelector(":scope > g")!;
    expect(pattern).toHaveAttribute("clip-path", `url(#${clip.id})`);
    expect(pattern.querySelectorAll("path")).toHaveLength(1);
    // Not an agent's circle, nor a contact's image.
    expect(avatar().querySelector("circle, rect, img")).toBeNull();
  });

  it("gives each one on screen its own clip", () => {
    renderWithProviders(
      <>
        <UserAvatar avatarRef="user-05" />
        <UserAvatar avatarRef="user-05" />
      </>,
    );
    const ids = [...document.querySelectorAll("clipPath")].map(({ id }) => id);
    expect(new Set(ids).size).toBe(2);
  });

  it.each([undefined, null, "avatar-05", "user-31"])(
    "falls back to a person on a circle for %j",
    (avatarRef) => {
      renderWithProviders(<UserAvatar avatarRef={avatarRef} />);
      expect(avatar().tagName.toLowerCase()).toBe("span");
      expect(avatar()).toHaveAttribute("aria-hidden", "true");
      expect(avatar().querySelector("svg path")).not.toBeNull();
    },
  );
});
