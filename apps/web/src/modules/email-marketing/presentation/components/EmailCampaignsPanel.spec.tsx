import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { makeEmailMetrics } from "@/test/factories";
import { renderWithProviders } from "@/test/render";
import type { EmailCampaign } from "@/modules/email-marketing/domain/entities/EmailMarketing";

const repositories = vi.hoisted(() => ({
  emailCampaigns: { list: vi.fn(), quota: vi.fn() },
  emailTemplates: { list: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { EmailCampaignsPanel } = await import("./EmailCampaignsPanel");
const { emailCampaigns, emailTemplates } = repositories;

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
  templateId: "t2",
  templateName: "Promo",
  status: "SCHEDULED",
  scheduledAt: "2026-01-12T12:00:00.000Z",
});
const DRAFT = campaign({ id: "d", name: "Rascunho de março" });

const render = (onOpen = vi.fn(), onNew = vi.fn()) => {
  renderWithProviders(<EmailCampaignsPanel onOpen={onOpen} onNew={onNew} />);
  return { onOpen, onNew };
};

beforeEach(() => {
  vi.resetAllMocks();
  emailCampaigns.list.mockResolvedValue([SENDING, SCHEDULED, DRAFT]);
  emailTemplates.list.mockResolvedValue([]);
  emailCampaigns.quota.mockResolvedValue({
    connected: true,
    sentToday: 40,
    dailyLimit: 100,
    remaining: 60,
    resetsAt: "2026-12-02T00:00:00.000Z",
    sendingCampaigns: 1,
  });
});

describe("EmailCampaignsPanel", () => {
  it("lists every campaign with its progress and rates", async () => {
    render();
    expect(await screen.findByText("Black Friday")).toBeInTheDocument();
    expect(screen.getByText("Natal")).toBeInTheDocument();
    expect(screen.getByText("40 de 100")).toBeInTheDocument();
    // Opened 50%, delivered 95%.
    expect(screen.getByText("95%")).toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(document.querySelectorAll('[data-cy="ring-progress"]')).toHaveLength(3);
  });

  it("finds a campaign by its name", async () => {
    render();
    await screen.findByText("Black Friday");
    await userEvent.type(screen.getByPlaceholderText("Buscar campanha"), "natal");
    expect(screen.queryByText("Black Friday")).not.toBeInTheDocument();
    expect(screen.getByText("Natal")).toBeInTheDocument();
  });

  it("opens a campaign from its row", async () => {
    const { onOpen } = render();
    await userEvent.click(await screen.findByText("Black Friday"));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: "s" }));
  });

  it("offers a first campaign when there is none", async () => {
    emailCampaigns.list.mockResolvedValue([]);
    const { onNew } = render();
    await userEvent.click(await screen.findByRole("button", { name: "Nova campanha" }));
    expect(onNew).toHaveBeenCalledTimes(1);
  });
});
