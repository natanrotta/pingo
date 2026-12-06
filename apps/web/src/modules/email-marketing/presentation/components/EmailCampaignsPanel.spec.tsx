import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { makeEmailMetrics } from "@/test/factories";
import { renderWithProviders } from "@/test/render";
import type { EmailCampaign } from "@/modules/email-marketing/domain/entities/EmailMarketing";

const repositories = vi.hoisted(() => ({
  emailCampaigns: { list: vi.fn(), quota: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { EmailCampaignsPanel } = await import("./EmailCampaignsPanel");
const { groupByTest } = await import(
  "@/modules/email-marketing/presentation/utils/campaignDisplay"
);
const { emailCampaigns } = repositories;

const counts = {
  QUEUED: 0,
  SENDING: 0,
  SENT: 0,
  DELIVERED: 0,
  BOUNCED: 0,
  COMPLAINED: 0,
  FAILED: 0,
  SUPPRESSED: 0,
  SKIPPED: 0,
  total: 0,
};

const campaign = (overrides: Partial<EmailCampaign>): EmailCampaign => ({
  id: "c",
  name: "Campanha",
  templateId: "t",
  templateName: "Convite",
  templateDeleted: false,
  subject: null,
  preheader: null,
  ctaUrl: null,
  abTest: null,
  status: "DRAFT",
  pausedReason: null,
  scheduledAt: null,
  startedAt: null,
  completedAt: null,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
  counts,
  metrics: makeEmailMetrics(),
  ...overrides,
});

const SENDING = campaign({
  id: "s",
  name: "Black Friday",
  status: "SENDING",
  counts: { ...counts, SENT: 40, QUEUED: 60, total: 100 },
  metrics: makeEmailMetrics({
    sent: 40,
    delivered: 38,
    opened: 19,
    clicked: 4,
    rates: { delivered: 0.95, opened: 0.5, clicked: 4 / 38, clickedOfOpened: 4 / 19 },
  }),
});
const SCHEDULED = campaign({
  id: "sc",
  name: "Natal",
  status: "SCHEDULED",
  scheduledAt: "2026-01-12T12:00:00.000Z",
});
const VARIATION_B = campaign({
  id: "vb",
  name: "Assunto B",
  abTest: { id: "test", name: "Teste de assunto", label: "B" },
});
const VARIATION_A = campaign({
  id: "va",
  name: "Assunto A",
  abTest: { id: "test", name: "Teste de assunto", label: "A" },
});

beforeEach(() => {
  vi.resetAllMocks();
  emailCampaigns.list.mockResolvedValue([SENDING, SCHEDULED, VARIATION_B, VARIATION_A]);
  emailCampaigns.quota.mockResolvedValue({
    connected: true,
    sentToday: 100,
    dailyLimit: 100,
    remaining: 0,
    resetsAt: "2026-12-02T00:00:00.000Z",
    sendingCampaigns: 1,
  });
});

describe("EmailCampaignsPanel", () => {
  it("shows the quota, the progress and when each one goes", async () => {
    renderWithProviders(<EmailCampaignsPanel />);
    expect(await screen.findByText("Cota de hoje 100/100")).toBeInTheDocument();
    expect(await screen.findByText("Black Friday")).toBeInTheDocument();
    expect(screen.getByText("40 de 100 enviados")).toBeInTheDocument();
    expect(screen.getByText("começa em 12/01 às 09:00")).toBeInTheDocument();
    expect(
      screen.getByText("Aguardando a cota · volta às 21:00"),
    ).toBeInTheDocument();
    expect(screen.getByText("Variação A · Teste de assunto")).toBeInTheDocument();
  });

  it("shows the delivered, opened and click rates of each one", async () => {
    renderWithProviders(<EmailCampaignsPanel />);
    await screen.findByText("Black Friday");
    expect(screen.getByRole("columnheader", { name: "% entregues" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "% abertos" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "% cliques" })).toBeInTheDocument();
    expect(screen.getByText("95%")).toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getByText("10,5%")).toBeInTheDocument();
  });

  it("filters by status", async () => {
    renderWithProviders(<EmailCampaignsPanel />);
    await screen.findByText("Black Friday");
    await userEvent.selectOptions(
      screen.getByLabelText("Filtrar por status"),
      "SCHEDULED",
    );
    expect(emailCampaigns.list).toHaveBeenLastCalledWith(
      "SCHEDULED",
      expect.anything(),
    );
  });
});

describe("groupByTest", () => {
  it("puts each test's variations together by letter, then the rest", () => {
    const groups = groupByTest([SENDING, VARIATION_B, VARIATION_A], "Sem teste");
    expect(groups.map((g) => [g.label, g.rows.map((r) => r.id)])).toEqual([
      ["Teste de assunto", ["va", "vb"]],
      ["Sem teste", ["s"]],
    ]);
  });
});
