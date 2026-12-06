import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EMAIL_TEMPLATE_LIMITS, ErrorCodes } from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import { renderWithProviders } from "@/test/render";
import type { EmailTemplate } from "@/modules/email-marketing/domain/entities/EmailMarketing";

const repositories = vi.hoisted(() => ({
  emailTemplates: {
    list: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    sendTest: vi.fn(),
  },
  emailConnection: { get: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { EmailTemplateEditor } = await import("./EmailTemplateEditor");
const { emailTemplates } = repositories;

const TEMPLATE: EmailTemplate = {
  id: "t-1",
  name: "Boas-vindas",
  subject: "Oi {{primeiro_nome}}",
  preheader: null,
  ctaUrl: "https://cuidda.digital",
  html: "<p>Oi </p>",
  campaignCount: 0,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
};

const ANA = { name: "Ana Souza", email: "ana@x.com" };

const render = (template?: EmailTemplate, onCreated = vi.fn()) =>
  renderWithProviders(
    <EmailTemplateEditor
      template={template}
      recipient={ANA}
      onCreated={onCreated}
      onDeleted={vi.fn()}
    />,
  );

const htmlField = () => screen.getByLabelText("HTML") as HTMLTextAreaElement;
const upload = (file: File) =>
  fireEvent.change(screen.getByLabelText("Enviar arquivo .html"), {
    target: { files: [file] },
  });

beforeEach(() => {
  vi.resetAllMocks();
  emailTemplates.update.mockImplementation(async (id: string, input) => ({
    ...TEMPLATE,
    ...input,
    id,
  }));
  emailTemplates.create.mockImplementation(async (input) => ({
    ...TEMPLATE,
    ...input,
    id: "t-new",
  }));
  emailTemplates.sendTest.mockResolvedValue({ to: ANA.email });
});

describe("EmailTemplateEditor", () => {
  it("shows the subject filled for the sample contact", () => {
    render(TEMPLATE);
    expect(screen.getByText("Oi Ana")).toBeInTheDocument();
  });

  it("inserts a variable where the cursor is", async () => {
    render(TEMPLATE);
    const field = htmlField();
    field.focus();
    field.setSelectionRange(6, 6);
    await userEvent.click(
      screen.getByRole("button", { name: "Inserir primeiro_nome" }),
    );
    expect(field.value).toBe("<p>Oi {{primeiro_nome}}</p>");
  });

  it("shows the preview with the variables filled for the signed-in user", () => {
    render({ ...TEMPLATE, html: "<p>Oi {{primeiro_nome}}</p>" });
    // With the unsubscribe footer the person gets (its link leads nowhere).
    const srcdoc = screen.getByTitle("Pré-visualização").getAttribute("srcdoc");
    expect(srcdoc).toMatch(/^<p>Oi Ana<\/p><div [^>]*>Não quer mais receber estes e-mails\? <a href="#"/);
    expect(screen.getByTitle("Pré-visualização")).toHaveAttribute("sandbox", "");
  });

  it("loads an .html file into the HTML", async () => {
    render(TEMPLATE);
    upload(new File(["<h1>Promo</h1>"], "promo.html", { type: "text/html" }));
    await waitFor(() => expect(htmlField().value).toBe("<h1>Promo</h1>"));
  });

  it("refuses a file that is not HTML, or is over the limit", async () => {
    render(TEMPLATE);
    upload(new File(["x"], "promo.txt", { type: "text/plain" }));
    expect(await screen.findByText("Envie um arquivo .html.")).toBeInTheDocument();

    upload(
      new File(["x".repeat(EMAIL_TEMPLATE_LIMITS.htmlBytes + 1)], "big.html", {
        type: "text/html",
      }),
    );
    expect(await screen.findByText("O HTML passa de 512 KB.")).toBeInTheDocument();
    expect(htmlField().value).toBe("<p>Oi </p>");
  });

  it("saves a change, and only while there is one", async () => {
    render(TEMPLATE);
    const save = screen.getByRole("button", { name: "Salvar" });
    expect(save).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Nome"), " 2");
    await userEvent.click(save);
    await waitFor(() =>
      expect(emailTemplates.update).toHaveBeenCalledWith("t-1", {
        name: "Boas-vindas 2",
        subject: "Oi {{primeiro_nome}}",
        preheader: null,
        ctaUrl: "https://cuidda.digital",
        html: "<p>Oi </p>",
      }),
    );
  });

  it("sends the saved template to the user without saving again", async () => {
    render(TEMPLATE);
    await userEvent.click(screen.getByRole("button", { name: "Enviar teste para mim" }));
    await waitFor(() => expect(emailTemplates.sendTest).toHaveBeenCalledWith("t-1"));
    expect(emailTemplates.update).not.toHaveBeenCalled();
  });

  it("creates a new template before sending its test", async () => {
    const onCreated = vi.fn();
    render(undefined, onCreated);
    await userEvent.type(screen.getByLabelText("Nome"), "Promo");
    await userEvent.type(screen.getByLabelText("Assunto"), "Oferta");
    await userEvent.type(screen.getByLabelText("Link do botão"), "https://x.com");
    fireEvent.change(htmlField(), { target: { value: "<p>Oi</p>" } });
    await userEvent.click(screen.getByRole("button", { name: "Enviar teste para mim" }));

    await waitFor(() => expect(emailTemplates.sendTest).toHaveBeenCalledWith("t-new"));
    expect(emailTemplates.create).toHaveBeenCalledWith({
      name: "Promo",
      subject: "Oferta",
      preheader: null,
      ctaUrl: "https://x.com",
      html: "<p>Oi</p>",
    });
    expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ id: "t-new" }));
  });

  it("does not save or send a draft that is not valid", async () => {
    render();
    await userEvent.click(screen.getByRole("button", { name: "Enviar teste para mim" }));
    expect(
      await screen.findByText("Informe um link que comece com http:// ou https://."),
    ).toBeInTheDocument();
    expect(emailTemplates.create).not.toHaveBeenCalled();
    expect(emailTemplates.sendTest).not.toHaveBeenCalled();
  });

  it("shows the sanitized HTML the API saved, which is what will be sent", async () => {
    emailTemplates.update.mockImplementation(async (id: string, input) => ({
      ...TEMPLATE,
      ...input,
      id,
      html: "<p>Oi</p>",
    }));
    render(TEMPLATE);
    fireEvent.change(htmlField(), {
      target: { value: '<p>Oi</p><script>x()</script>' },
    });
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(htmlField().value).toBe("<p>Oi</p>"));
    expect(screen.getByTitle("Pré-visualização").getAttribute("srcdoc")).toMatch(
      /^<p>Oi<\/p><div /,
    );
  });

  it("says on the HTML why the API refused it", async () => {
    emailTemplates.update.mockRejectedValue(
      new AppError("x", ErrorCodes.EMAIL_TEMPLATE_HTML_REFUSED, 422, {
        reason: "variable_in_url",
      }),
    );
    render(TEMPLATE);
    fireEvent.change(htmlField(), { target: { value: '<a href="{{nome}}">a</a>' } });
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(
      await screen.findByText(
        "Em links e imagens, só {{cta_url}} ou {{descadastro}} podem ser usados, e no começo do endereço.",
      ),
    ).toBeInTheDocument();
  });
});
