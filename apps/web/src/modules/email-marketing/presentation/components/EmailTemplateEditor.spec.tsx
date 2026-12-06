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
  html: "<p>Oi </p>",
  campaignCount: 0,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
};

const render = async (template: EmailTemplate | null = null) => {
  const view = renderWithProviders(
    <EmailTemplateEditor template={template} onClose={vi.fn()} />,
  );
  // The modal portals in on a later tick.
  await screen.findByLabelText("Nome");
  return view;
};

const htmlField = () => screen.getByLabelText("Código HTML") as HTMLTextAreaElement;
const showHtml = () => userEvent.click(screen.getByRole("radio", { name: "HTML" }));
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
  emailTemplates.sendTest.mockResolvedValue({ to: "ana@x.com" });
});

describe("EmailTemplateEditor", () => {
  it("has only a name, a subject and the HTML: no button link, preheader or variables", async () => {
    await render(TEMPLATE);
    await showHtml();
    expect(screen.getByLabelText("Nome")).toBeInTheDocument();
    expect(screen.getByLabelText("Assunto")).toBeInTheDocument();
    expect(htmlField()).toBeInTheDocument();
    expect(screen.queryByLabelText("Link do botão")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Pré-cabeçalho")).not.toBeInTheDocument();
    expect(screen.queryByText("Variáveis")).not.toBeInTheDocument();
  });

  it("shows the subject as it is", async () => {
    await render(TEMPLATE);
    expect(screen.getByText("Oi {{primeiro_nome}}")).toBeInTheDocument();
  });

  it("shows the preview with the HTML as it is and the unsubscribe footer", async () => {
    await render({ ...TEMPLATE, html: "<p>Oi {{primeiro_nome}}</p>" });
    // The footer every campaign e-mail gets (its link leads nowhere here).
    const srcdoc = screen.getByTitle("Pré-visualização").getAttribute("srcdoc");
    expect(srcdoc).toMatch(/^<p>Oi \{\{primeiro_nome\}\}<\/p><div [^>]*>Não quer mais receber estes e-mails\? <a href="#"/);
    expect(screen.getByTitle("Pré-visualização")).toHaveAttribute("sandbox", "");
  });

  it("loads an .html file into the HTML", async () => {
    await render(TEMPLATE);
    upload(new File(["<h1>Promo</h1>"], "promo.html", { type: "text/html" }));
    await waitFor(() => expect(htmlField().value).toBe("<h1>Promo</h1>"));
  });

  it("refuses a file that is not HTML, or is over the limit", async () => {
    await render(TEMPLATE);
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
    await render(TEMPLATE);
    const save = screen.getByRole("button", { name: "Salvar" });
    expect(save).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Nome"), " 2");
    await userEvent.click(save);
    await waitFor(() =>
      expect(emailTemplates.update).toHaveBeenCalledWith("t-1", {
        name: "Boas-vindas 2",
        subject: "Oi {{primeiro_nome}}",
        html: "<p>Oi </p>",
      }),
    );
  });

  it("sends the saved template to the user without saving again", async () => {
    await render(TEMPLATE);
    await userEvent.click(screen.getByRole("button", { name: "Enviar teste para mim" }));
    await waitFor(() => expect(emailTemplates.sendTest).toHaveBeenCalledWith("t-1"));
    expect(emailTemplates.update).not.toHaveBeenCalled();
  });

  it("creates a new template before sending its test", async () => {
    await render();
    await userEvent.type(screen.getByLabelText("Nome"), "Promo");
    await userEvent.type(screen.getByLabelText("Assunto"), "Oferta");
    fireEvent.change(htmlField(), { target: { value: "<p>Oi</p>" } });
    await userEvent.click(screen.getByRole("button", { name: "Enviar teste para mim" }));

    await waitFor(() => expect(emailTemplates.sendTest).toHaveBeenCalledWith("t-new"));
    expect(emailTemplates.create).toHaveBeenCalledWith({
      name: "Promo",
      subject: "Oferta",
      html: "<p>Oi</p>",
    });
    // Saved, it is edited as itself: its name heads the modal.
    expect(await screen.findByText("Promo", { selector: "h2" })).toBeInTheDocument();
  });

  it("does not save or send a draft that is not valid", async () => {
    await render();
    await userEvent.click(screen.getByRole("button", { name: "Enviar teste para mim" }));
    expect(await screen.findAllByText("Preencha este campo.")).toHaveLength(3);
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
    await render(TEMPLATE);
    await showHtml();
    fireEvent.change(htmlField(), {
      target: { value: '<p>Oi</p><script>x()</script>' },
    });
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(htmlField().value).toBe("<p>Oi</p>"));
    await userEvent.click(screen.getByRole("radio", { name: "Prévia" }));
    expect(screen.getByTitle("Pré-visualização").getAttribute("srcdoc")).toMatch(
      /^<p>Oi<\/p><div /,
    );
  });

  it("says on the HTML why the API refused it", async () => {
    emailTemplates.update.mockRejectedValue(
      new AppError("x", ErrorCodes.EMAIL_TEMPLATE_HTML_REFUSED, 422, {
        reason: "too_deep",
      }),
    );
    await render(TEMPLATE);
    await showHtml();
    fireEvent.change(htmlField(), { target: { value: "<div><p>a</p></div>" } });
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(
      await screen.findByText("O HTML tem elementos aninhados demais."),
    ).toBeInTheDocument();
  });
});
