import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { ChatAvatar } from "./ChatAvatar";

const avatar = () =>
  document.querySelector<HTMLElement>("[data-cy='chat-avatar']")!;

describe("ChatAvatar", () => {
  it("shows the initials of a contact with no photo, out of the reading", () => {
    renderWithProviders(<ChatAvatar name="Ana Souza" />);
    expect(avatar()).toHaveTextContent("AS");
    // The name is written beside it: the picture adds nothing to read.
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("draws a glyph, never initials, for a group or a contact with no name", () => {
    const { unmount } = renderWithProviders(
      <ChatAvatar name="Família" isGroup />,
    );
    expect(avatar()).not.toHaveTextContent("F");
    expect(avatar().querySelector("svg")).not.toBeNull();
    unmount();
    renderWithProviders(<ChatAvatar name={null} />);
    expect(avatar()).toHaveTextContent("");
    expect(avatar().querySelector("svg")).not.toBeNull();
  });

  it("names its channel seal, with the device when given", () => {
    const { unmount } = renderWithProviders(
      <ChatAvatar name="Ana" channel="INSTAGRAM" />,
    );
    expect(screen.getByRole("img", { name: "Instagram" })).toBeInTheDocument();
    unmount();
    renderWithProviders(
      <ChatAvatar
        name="Ana"
        channel="WHATSAPP_OFFICIAL"
        channelLabel="API oficial · Vendas"
      />,
    );
    expect(
      screen.getByRole("img", { name: "API oficial · Vendas" }),
    ).toBeInTheDocument();
  });

  it("loads the contact's photo when the channel gave one", () => {
    renderWithProviders(
      <ChatAvatar name="Ana Souza" src="https://api.test/media/avatars/c1" />,
    );
    expect(avatar().querySelector("img")).toHaveAttribute(
      "src",
      "https://api.test/media/avatars/c1",
    );
  });

  it("shows the contact's illustration when there is no photo", () => {
    renderWithProviders(<ChatAvatar name="Ana Souza" avatarRef="avatar-05" />);
    expect(avatar()).not.toHaveTextContent("AS");
    expect(
      avatar().querySelector("[data-cy='chat-avatar-illustration']"),
    ).toHaveAttribute("src", expect.stringContaining("avatar-05"));
  });

  it("prefers the photo to the illustration", () => {
    renderWithProviders(
      <ChatAvatar name="Ana" src="/media/avatars/c1" avatarRef="avatar-05" />,
    );
    expect(
      avatar().querySelector("[data-cy='chat-avatar-illustration']"),
    ).toBeNull();
  });

  it("stacks three illustrations for a group without a photo", () => {
    renderWithProviders(<ChatAvatar name="Família" isGroup groupSeed="g1" />);
    expect(
      avatar().querySelectorAll("[data-cy='chat-avatar-illustration']"),
    ).toHaveLength(3);
  });
});
