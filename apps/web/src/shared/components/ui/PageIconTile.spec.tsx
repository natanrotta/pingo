import { describe, expect, it } from "vitest";
import { FiMail } from "@/shared/components/icons";
import { renderWithProviders } from "@/test/render";
import { PageHeader } from "./PageHeader";
import { PageIconTile } from "./PageIconTile";

describe("PageIconTile", () => {
  it("is a decorative tile", () => {
    const { container } = renderWithProviders(<PageIconTile icon={FiMail} />);

    expect(
      container.querySelector('[data-cy="page-icon-tile"]'),
    ).toHaveAttribute("aria-hidden");
  });

  it("is the tile the page header puts before the title", () => {
    const { container } = renderWithProviders(
      <PageHeader icon={FiMail} title="E-mail" />,
    );

    expect(
      container.querySelector('[data-cy="page-icon-tile"]'),
    ).toBeInTheDocument();
  });

  it("gives way to the breadcrumb on a child page", () => {
    const { container } = renderWithProviders(
      <PageHeader
        icon={FiMail}
        title="Novo template"
        parent={{ label: "E-mail", to: "/email-marketing" }}
      />,
    );

    expect(container.querySelector('[data-cy="page-icon-tile"]')).toBeNull();
  });
});
