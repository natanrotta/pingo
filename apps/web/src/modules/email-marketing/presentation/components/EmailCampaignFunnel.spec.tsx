import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { makeEmailMetrics } from "@/test/factories";
import { renderWithProviders } from "@/test/render";
import { EmailCampaignFunnel } from "./EmailCampaignFunnel";

const METRICS = makeEmailMetrics({
  audience: 250,
  sent: 200,
  delivered: 190,
  opened: 95,
  clicked: 19,
  bounced: 6,
  complained: 1,
  failed: 2,
  suppressed: 0,
  unsubscribed: 3,
  rates: { delivered: 0.95, opened: 0.5, clicked: 0.1, clickedOfOpened: 0.2 },
});

const section = (cy: string) =>
  within(document.querySelector<HTMLElement>(`[data-cy="${cy}"]`)!);

describe("EmailCampaignFunnel", () => {
  it("shows each step of the funnel with the rate of the one before", () => {
    renderWithProviders(<EmailCampaignFunnel metrics={METRICS} isLive={false} />);
    const funnel = section("email-funnel");
    expect(funnel.getByText("200")).toBeInTheDocument();
    expect(funnel.getByText("de 250 no público")).toBeInTheDocument();
    expect(funnel.getByText("95% dos enviados")).toBeInTheDocument();
    expect(funnel.getByText("50% dos entregues")).toBeInTheDocument();
    expect(funnel.getByText("10% dos entregues")).toBeInTheDocument();
    expect(funnel.getByText("20% de quem abriu")).toBeInTheDocument();
    expect(screen.queryByText("Atualizando a cada 15 s")).not.toBeInTheDocument();
  });

  it("shows the problems as a share of what was sent", () => {
    renderWithProviders(<EmailCampaignFunnel metrics={METRICS} isLive />);
    const problems = section("email-problems");
    expect(problems.getByText("Rejeitados")).toBeInTheDocument();
    expect(problems.getByText("3% dos enviados")).toBeInTheDocument();
    expect(problems.getByText("Marcados como spam")).toBeInTheDocument();
    expect(problems.getByText("0,5% dos enviados")).toBeInTheDocument();
    expect(problems.getByText("Descadastrados")).toBeInTheDocument();
    expect(problems.getByText("1,5% dos enviados")).toBeInTheDocument();
    expect(screen.getByText("Atualizando a cada 15 s")).toBeInTheDocument();
  });

  it("has no rate before anything was sent", () => {
    renderWithProviders(
      <EmailCampaignFunnel metrics={makeEmailMetrics({ audience: 10 })} isLive={false} />,
    );
    // Delivered, and each of the five problems.
    expect(screen.getAllByText("— dos enviados")).toHaveLength(6);
  });
});
