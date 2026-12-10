import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { AgentAvatar } from "./AgentAvatar";

describe("AgentAvatar", () => {
  it("is an image with the agent's name and its colour", () => {
    renderWithProviders(<AgentAvatar color={2} name="SDR Bot" />);

    const avatar = screen.getByRole("img", { name: "SDR Bot" });
    expect(avatar.querySelector("circle")).toBeInTheDocument();
    expect(avatar.querySelectorAll("rect")).toHaveLength(2);
  });

  it("is decoration when the name is already beside it", () => {
    renderWithProviders(<AgentAvatar color={0} />);

    expect(document.querySelector("[data-cy='agent-avatar']")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});
