import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { makeEmailMetrics } from "@/test/factories";
import { renderWithProviders } from "@/test/render";
import type { EmailCampaignDetail } from "@/modules/email-marketing/domain/entities/EmailMarketing";

const repositories = vi.hoisted(() => ({
  emailCampaigns: {
    getById: vi.fn(),
    run: vi.fn(),
    schedule: vi.fn(),
    quota: vi.fn(),
    recipients: vi.fn(),
  },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { EmailCampaignModal } = await import("./EmailCampaignModal");
const { emailCampaigns } = repositories;

const counts = {
  QUEUED: 60,
  SENDING: 0,
  SENT: 40,
  DELIVERED: 0,
  BOUNCED: 0,
  COMPLAINED: 0,
  FAILED: 0,
  SUPPRESSED: 0,
  SKIPPED: 0,
  total: 100,
};

const SENDING: EmailCampaignDetail = {
  id: "c1",
  name: "Black Friday",
  templateId: "t1",
  templateName: "Promo",
  templateDeleted: false,
  subject: "Só hoje",
  status: "SENDING",
  pausedReason: null,
  scheduledAt: null,
  startedAt: "2026-12-01T10:00:00.000Z",
  completedAt: null,
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
  counts,
  metrics: makeEmailMetrics({ sent: 40 }),
  estimatedDays: 1,
  sharingWith: 0,
  missingVariables: [],
};

const render = (campaignId: string | null = "c1") => {
  const props = { onClose: vi.fn(), onOpenTemplate: vi.fn() };
  const view = renderWithProviders(
    <EmailCampaignModal campaignId={campaignId} {...props} />,
  );
  return { ...props, ...view };
};

beforeEach(() => {
  vi.resetAllMocks();
  seat.role = "ADMIN";
  seat.features = ["CONTACTS"];
  emailCampaigns.getById.mockResolvedValue(SENDING);
  emailCampaigns.run.mockResolvedValue({ ...SENDING, status: "PAUSED" });
  emailCampaigns.quota.mockResolvedValue({
    connected: true,
    sentToday: 40,
    dailyLimit: 100,
    remaining: 60,
    resetsAt: "2026-12-02T00:00:00.000Z",
    sendingCampaigns: 1,
  });
  emailCampaigns.recipients.mockResolvedValue({
    recipients: [],
    nextCursor: null,
  });
});

describe("EmailCampaignModal", () => {
  it("says, before it is sent, who has nothing for a variable", async () => {
    emailCampaigns.getById.mockResolvedValue({
      ...SENDING,
      status: "DRAFT",
      missingVariables: [
        { variable: "contato.primeiro_nome", count: 12, hasFallback: true },
        { variable: "contato.telefone", count: 1, hasFallback: false },
      ],
    });
    render();
    expect(
      await screen.findByText(
        "Primeiro nome: 12 contatos não têm e recebem o texto alternativo.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Telefone: 1 contato não tem e recebe o e-mail com esse espaço em branco.",
      ),
    ).toBeInTheDocument();
  });

  it("shows the campaign with its state and pauses it from the header", async () => {
    render();
    expect(await screen.findByText("Black Friday")).toBeInTheDocument();
    expect(screen.getByText("Enviando")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Retomar" }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Pausar" }));
    await waitFor(() =>
      expect(emailCampaigns.run).toHaveBeenCalledWith("c1", "pause"),
    );
  });

  it("asks before canceling a campaign being sent", async () => {
    render();
    await userEvent.click(
      await screen.findByRole("button", { name: "Cancelar" }),
    );
    expect(await screen.findByText("Cancelar a campanha?")).toBeInTheDocument();
    expect(emailCampaigns.run).not.toHaveBeenCalled();
  });

  it("reads the recipients only on the Contatos tab", async () => {
    render();
    await screen.findByText("Black Friday");
    expect(emailCampaigns.recipients).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("tab", { name: "Contatos" }));
    await waitFor(() => expect(emailCampaigns.recipients).toHaveBeenCalled());
  });

  it("finds a recipient on the API by name or e-mail", async () => {
    render();
    await userEvent.click(await screen.findByRole("tab", { name: "Contatos" }));
    await userEvent.type(
      screen.getByPlaceholderText("Buscar contato"),
      " ana ",
    );
    await waitFor(() =>
      expect(emailCampaigns.recipients).toHaveBeenLastCalledWith(
        "c1",
        { limit: 50, search: "ana" },
        expect.anything(),
      ),
    );
  });

  it("shows who clicked, how many times and when", async () => {
    emailCampaigns.recipients.mockResolvedValue({
      recipients: [
        {
          id: "r1",
          contactId: "k1",
          name: "Ana",
          email: "ana@x.com",
          status: "DELIVERED",
          error: null,
          sentAt: "2026-12-01T12:00:00.000Z",
          deliveredAt: null,
          openedAt: null,
          clickedAt: "2026-12-01T13:00:00.000Z",
          event: {
            type: "CLICKED",
            count: 4,
            firstAt: "2026-12-01T13:00:00.000Z",
            lastAt: "2026-12-03T13:00:00.000Z",
          },
        },
      ],
      nextCursor: null,
    });
    render();
    await userEvent.click(await screen.findByRole("tab", { name: "Contatos" }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Filtrar destinatários/ }),
    );
    await userEvent.click(await screen.findByText("Clicaram"));
    await waitFor(() =>
      expect(emailCampaigns.recipients).toHaveBeenLastCalledWith(
        "c1",
        { limit: 50, event: "CLICKED" },
        expect.anything(),
      ),
    );
    expect(await screen.findByText("Vezes")).toBeInTheDocument();
    expect(screen.getByText("Primeira vez")).toBeInTheDocument();
    expect(screen.getByText("Última vez")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
  });

  it("keeps the campaign on screen while it closes", async () => {
    const { rerender, onClose, onOpenTemplate } = render();
    await screen.findByText("Black Friday");
    rerender(
      <EmailCampaignModal
        campaignId={null}
        onClose={onClose}
        onOpenTemplate={onOpenTemplate}
      />,
    );
    // Asked for once: closing does not read another campaign.
    expect(emailCampaigns.getById).toHaveBeenCalledTimes(1);
  });
});

const seat = vi.hoisted(() => ({ role: "ADMIN", features: ["CONTACTS"] }));
vi.mock("@/modules/auth", () => ({
  useAuth: () => ({ user: { active: seat } }),
}));

it("allows viewing a campaign without administrative commands", async () => {
  seat.role = "USER";
  render();
  expect(await screen.findByText("Black Friday")).toBeInTheDocument();
  for (const name of ["Pausar", "Cancelar"]) {
    expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  }
});

it("allows stopping but not resuming without the contact grant", async () => {
  seat.features = [];
  emailCampaigns.getById.mockResolvedValue({ ...SENDING, status: "PAUSED" });
  render();
  expect(
    await screen.findByRole("button", { name: "Cancelar" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Retomar" }),
  ).not.toBeInTheDocument();
});
