import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { makeEmailMetrics } from "@/test/factories";
import { renderWithProviders } from "@/test/render";
import type { EmailAbComparisonRow } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { EmailAbComparison } from "./EmailAbComparison";

const row = (
  label: "A" | "B",
  delivered: number,
  clicked: number,
): EmailAbComparisonRow => ({
  campaignId: `c-${label}`,
  name: `Assunto ${label}`,
  label,
  status: "COMPLETED",
  metrics: makeEmailMetrics({
    sent: delivered,
    delivered,
    rates: { delivered: 1, opened: 0.4, clicked, clickedOfOpened: null },
  }),
});

describe("EmailAbComparison", () => {
  it("puts the variations side by side and highlights the best click rate", () => {
    renderWithProviders(
      <EmailAbComparison rows={[row("A", 150, 0.04), row("B", 120, 0.09)]} currentId="c-A" />,
    );
    expect(screen.getByText("A · Assunto A")).toBeInTheDocument();
    expect(screen.getByText("B · Assunto B")).toBeInTheDocument();
    expect(screen.getByText("4%")).toBeInTheDocument();
    expect(screen.getByText("9%")).toBeInTheDocument();
    expect(screen.getAllByText("Melhor taxa de cliques")).toHaveLength(1);
    expect(screen.queryByText(/ao menos 100 entregues/)).not.toBeInTheDocument();
  });

  it("highlights none until every variation has 100 delivered", () => {
    renderWithProviders(
      <EmailAbComparison rows={[row("A", 150, 0.04), row("B", 60, 0.3)]} currentId="c-A" />,
    );
    expect(screen.queryByText("Melhor taxa de cliques")).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "A melhor variação é destacada quando cada uma tiver ao menos 100 entregues.",
      ),
    ).toBeInTheDocument();
  });
});
