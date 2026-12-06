import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ErrorCodes } from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import { renderWithProviders } from "@/test/render";
import type { EmailTemplate } from "@/modules/email-marketing/domain/entities/EmailMarketing";

const repositories = vi.hoisted(() => ({
  emailTemplates: { list: vi.fn() },
  emailCampaigns: {
    abTests: vi.fn(),
    preview: vi.fn(),
    create: vi.fn(),
    abTaken: vi.fn(),
  },
  contacts: { list: vi.fn() },
  tags: { list: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { EmailCampaignWizard } = await import("./EmailCampaignWizard");
const { emailTemplates, emailCampaigns, contacts, tags } = repositories;

const TEMPLATE: EmailTemplate = {
  id: "t-1",
  name: "Convite",
  subject: "{{primeiro_nome}}, sua vaga",
  html: "<p>Oi</p>",
  campaignCount: 0,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
};


const render = (onCreated = vi.fn()) =>
  renderWithProviders(<EmailCampaignWizard onCreated={onCreated} />);

const next = () => userEvent.click(screen.getByRole("button", { name: /Continuar/ }));

beforeEach(() => {
  vi.resetAllMocks();
  emailTemplates.list.mockResolvedValue([TEMPLATE]);
  emailCampaigns.abTests.mockResolvedValue([]);
  emailCampaigns.preview.mockResolvedValue({
    matched: 3,
    withoutEmail: 1,
    unsubscribed: 2,
    inOtherVariation: 0,
    recipients: 2,
    estimatedDays: 1,
  });
  contacts.list.mockResolvedValue({
    contacts: [
      {
        id: "c-1",
        name: "Bia",
        email: "bia@x.com",
        phone: null,
        tags: [],
        source: "MANUAL",
        createdAt: "2026-12-01T10:00:00.000Z",
        updatedAt: "2026-12-01T10:00:00.000Z",
      },
      {
        id: "c-2",
        name: "Caio",
        email: null,
        phone: null,
        tags: [],
        source: "MANUAL",
        createdAt: "2026-12-01T10:00:00.000Z",
        updatedAt: "2026-12-01T10:00:00.000Z",
      },
    ],
    nextCursor: null,
    total: 2,
  });
  tags.list.mockResolvedValue([]);
  emailCampaigns.create.mockImplementation(async (input) => ({
    id: "camp-1",
    ...input,
  }));
});

const goToReview = async () => {
  await userEvent.type(screen.getByLabelText("Nome da campanha"), "Black Friday");
  await next();
  await userEvent.click(await screen.findByRole("radio", { name: /Convite/ }));
  await next();
  await screen.findByText("Bia");
  await next();
};

describe("EmailCampaignWizard", () => {
  it("does not leave a step with what it needs missing", async () => {
    render();
    await next();
    expect(screen.getByText("Dê um nome à campanha.")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Nome da campanha"), "Black Friday");
    await next();
    await next();
    expect(screen.getByText("Escolha um template.")).toBeInTheDocument();
  });

  it("previews the template's subject as it is, and its HTML with the unsubscribe footer", async () => {
    render();
    await userEvent.type(screen.getByLabelText("Nome da campanha"), "BF");
    await next();
    expect(
      await screen.findByText("{{primeiro_nome}}, sua vaga", { selector: "p" }),
    ).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("radio", { name: /Convite/ }));
    const preview = screen.getByTitle("Pré-visualização");
    expect(preview).toHaveAttribute("sandbox", "");
    expect(preview.getAttribute("srcdoc")).toContain("Descadastre-se");
  });

  it("disables a contact without an e-mail, and counts from step 3", async () => {
    render();
    await userEvent.type(screen.getByLabelText("Nome da campanha"), "BF");
    await next();
    expect(screen.queryByText("2 destinatários")).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole("radio", { name: /Convite/ }));
    await next();
    expect(await screen.findByText("Sem e-mail")).toBeInTheDocument();
    expect(await screen.findByText("2 destinatários")).toBeInTheDocument();
  });

  it("reviews who is left out, then creates and starts", async () => {
    const onCreated = vi.fn();
    render(onCreated);
    await goToReview();
    expect(
      await screen.findByText("1 sem e-mail · 2 bloqueados"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/utm_/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Criar e iniciar" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(emailCampaigns.create).toHaveBeenCalledWith({
      name: "Black Friday",
      templateId: "t-1",
      audience: { kind: "filter" },
      abTest: null,
      action: "start",
    });
  });

  it("saves a draft", async () => {
    render();
    await goToReview();
    await userEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    await waitFor(() =>
      expect(emailCampaigns.create).toHaveBeenCalledWith(
        expect.objectContaining({ action: "draft" }),
      ),
    );
  });

  it("goes back to the contacts on a conflict of the test", async () => {
    emailCampaigns.create.mockRejectedValue(
      new AppError("conflict", ErrorCodes.EMAIL_AB_CONTACT_CONFLICT, 409, {
        conflicting: 2,
      }),
    );
    render();
    await goToReview();
    await userEvent.click(screen.getByRole("button", { name: "Criar e iniciar" }));
    expect(
      await screen.findByText(/2 contatos já estão em outra variação/),
    ).toBeInTheDocument();
  });
});
