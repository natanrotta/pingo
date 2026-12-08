import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { AssigneeAvatar } from "./AssigneeAvatar";

const illustration = () =>
  document.querySelector<HTMLImageElement>(
    '[data-cy="user-avatar-illustration"]',
  );

describe("AssigneeAvatar", () => {
  it("draws the user with its illustration, named when a name is given", () => {
    renderWithProviders(
      <AssigneeAvatar
        assignee={{ type: "user", avatarRef: "avatar-11" }}
        name="Você"
      />,
    );

    expect(screen.getByRole("img", { name: "Você" })).toBeInTheDocument();
    expect(illustration()?.getAttribute("src")).toContain("avatar-11");
  });

  it.each([undefined, null, "avatar-99"])(
    "falls back to the person on a circle for the illustration %j",
    (avatarRef) => {
      renderWithProviders(
        <AssigneeAvatar assignee={{ type: "user", avatarRef }} />,
      );

      const avatar = document.querySelector('[data-cy="user-avatar"]');
      expect(avatar).toHaveAttribute("aria-hidden", "true");
      expect(avatar?.querySelector("svg")).not.toBeNull();
      expect(illustration()).toBeNull();
    },
  );

  it("never draws an illustration for an agent or for nobody", () => {
    renderWithProviders(
      <>
        <AssigneeAvatar assignee={{ type: "agent", color: 3 }} name="SDR" />
        <AssigneeAvatar assignee={null} name="Ninguém" />
      </>,
    );

    expect(screen.getByRole("img", { name: "SDR" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Ninguém" })).toHaveAttribute(
      "data-cy",
      "assignee-avatar-none",
    );
    expect(illustration()).toBeNull();
    expect(document.querySelector('[data-cy="user-avatar"]')).toBeNull();
  });
});
