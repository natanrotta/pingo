import { describe, expect, it } from "vitest";
import { FiMail } from "@/shared/components/icons";
import { renderWithProviders } from "@/test/render";
import { PageHeader } from "./PageHeader";
import { PageIconTile } from "./PageIconTile";

describe("PageIconTile", () => {
  it("is decorative and carries its accent", () => {
    const { container } = renderWithProviders(
      <PageIconTile icon={FiMail} accent="pink" />,
    );

    const tile = container.querySelector("[data-accent]");
    expect(tile).toHaveAttribute("data-accent", "pink");
    expect(tile).toHaveAttribute("aria-hidden");
  });

  it("falls back to gray", () => {
    const { container } = renderWithProviders(<PageIconTile icon={FiMail} />);

    expect(container.querySelector("[data-accent]")).toHaveAttribute(
      "data-accent",
      "gray",
    );
  });

  it("is the tile the page header puts before the title", () => {
    const { container } = renderWithProviders(
      <PageHeader icon={FiMail} accent="blue" title="E-mail" />,
    );

    expect(container.querySelector("[data-accent]")).toHaveAttribute(
      "data-accent",
      "blue",
    );
  });

  it("gives way to the breadcrumb on a child page", () => {
    const { container } = renderWithProviders(
      <PageHeader
        icon={FiMail}
        accent="blue"
        title="Novo template"
        parent={{ label: "E-mail", to: "/email-marketing" }}
      />,
    );

    expect(container.querySelector("[data-accent]")).toBeNull();
  });
});
