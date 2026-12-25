import { useImperativeHandle, type Ref } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EMAIL_TEMPLATE_LIMITS, ErrorCodes } from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import { makeContact } from "@/test/factories";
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
  contacts: { list: vi.fn() },
}));
vi.mock("@/modules/auth", () => ({
  useAuth: () => ({ user: { name: "Natan Rocha", email: "natan@x.com" } }),
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));
const notify = vi.hoisted(() => ({
  showSuccess: vi.fn(),
  showError: vi.fn(),
  showWarning: vi.fn(),
  showInfo: vi.fn(),
}));
vi.mock("@/shared/hooks/useNotify", () => ({ useNotify: () => notify }));
// The code editor (CodeMirror) has its own spec: here a textarea stands in.
vi.mock("@/shared/components/ui/CodeView", () => ({
  CodeView: ({
    value,
    onChange,
    ariaLabel,
    ref,
  }: {
    value: string;
    onChange: (value: string) => void;
    ariaLabel: string;
    ref?: Ref<{ insert: (text: string) => void }>;
  }) => {
    useImperativeHandle(ref, () => ({ insert: (text) => onChange(value + text) }));
    return (
    <textarea
      aria-label={ariaLabel}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
    );
  },
}));

const { EmailTemplateEditor } = await import("./EmailTemplateEditor");
const { emailTemplates } = repositories;

const TEMPLATE: EmailTemplate = {
  id: "t-1",
  name: "Boas-vindas",
  subject: "Oi {{contato.primeiro_nome}}",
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
const sendTest = async () => {
  await userEvent.click(screen.getByRole("button", { name: "Mais ações do template" }));
  // The menu is still fading in: a pointer check would see it as inert.
  fireEvent.click(await screen.findByRole("menuitem", { name: "Enviar teste para mim" }));
};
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
  it("has only a name, a subject and the HTML: no button link, or preheader", async () => {
    await render(TEMPLATE);
    await showHtml();
    expect(screen.getByLabelText("Nome")).toBeInTheDocument();
    expect(screen.getByLabelText("Assunto")).toBeInTheDocument();
    expect(htmlField()).toBeInTheDocument();
    expect(screen.queryByLabelText("Link do botão")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Pré-cabeçalho")).not.toBeInTheDocument();
  });

  it("shows it with the member's data, or a contact's", async () => {
    repositories.contacts.list.mockResolvedValue({
      contacts: [makeContact({ id: "ana", name: "Ana Souza", email: "ana@x.com" })],
      nextCursor: null,
      total: 1,
    });
    await render({ ...TEMPLATE, html: "<p>{{contato.nome}} · {{contato.cargo}}</p>" });
    expect(screen.getByText("Oi Natan")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dados de: Você" }));
    await userEvent.click(await screen.findByRole("option", { name: /Ana Souza/ }));
    expect(await screen.findByText("Oi Ana")).toBeInTheDocument();
    expect(screen.getByTitle("Pré-visualização").getAttribute("srcdoc")).toMatch(
      /^<p>Ana Souza · \{\{contato\.cargo\}\}<\/p>/,
    );
  });

  it("inserts a variable in the subject and in the HTML", async () => {
    await render(TEMPLATE);
    const insert = async (where: string, name: string) => {
      await userEvent.click(screen.getByRole("button", { name: where }));
      fireEvent.click(await screen.findByRole("menuitem", { name }));
    };
    const subject = screen.getByLabelText<HTMLInputElement>("Assunto");
    subject.setSelectionRange(0, 2);
    await insert("Inserir variável no assunto", "Nome");
    expect(subject.value).toBe("{{contato.nome | 'cliente'}} {{contato.primeiro_nome}}");
    await showHtml();
    await insert("Inserir variável no HTML", "Telefone");
    expect(htmlField().value).toBe("<p>Oi </p>{{contato.telefone}}");
  });

  it("says on its field which variable it does not know, and saves nothing", async () => {
    await render(TEMPLATE);
    await showHtml();
    fireEvent.change(htmlField(), { target: { value: "<p>{{contato.cargo}}</p>" } });
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(
      await screen.findByText(/^Variável desconhecida: contato\.cargo\./),
    ).toBeInTheDocument();
    expect(emailTemplates.update).not.toHaveBeenCalled();
  });

  it("shows the preview with the HTML and the unsubscribe footer", async () => {
    await render({ ...TEMPLATE, html: "<p>Oi {{contato.primeiro_nome}}</p>" });
    // The footer every campaign e-mail gets (its link leads nowhere here).
    const srcdoc = screen.getByTitle("Pré-visualização").getAttribute("srcdoc");
    expect(srcdoc).toMatch(/^<p>Oi Natan<\/p><div [^>]*>Não quer mais receber estes e-mails\? <a href="#"/);
    expect(screen.getByTitle("Pré-visualização")).toHaveAttribute("sandbox", "");
  });

  it("loads an .html file into the HTML", async () => {
    await render(TEMPLATE);
    upload(new File(["<h1>Promo</h1>"], "promo.html", { type: "text/html" }));
    await waitFor(() => expect(htmlField().value).toBe("<h1>Promo</h1>"));
  });

  it("shows the saved HTML formatted, without counting it as a change", async () => {
    await render({ ...TEMPLATE, html: "<div><p>Oi</p></div>" });
    await showHtml();
    expect(htmlField().value).toBe("<div>\n  <p>Oi</p>\n</div>");
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled();
  });

  it("formats pasted HTML on request", async () => {
    await render(TEMPLATE);
    await showHtml();
    fireEvent.change(htmlField(), { target: { value: "<table><tr><td>a</td></tr></table>" } });
    await userEvent.click(screen.getByRole("button", { name: "Formatar" }));
    expect(htmlField().value).toBe(
      "<table>\n  <tr>\n    <td>a</td>\n  </tr>\n</table>",
    );
  });

  it("does not warn when the API only changed the spacing", async () => {
    emailTemplates.update.mockImplementation(async (id: string, input) => ({
      ...TEMPLATE,
      ...input,
      id,
      html: input.html.replace(/\s+/g, ""),
    }));
    await render(TEMPLATE);
    await showHtml();
    fireEvent.change(htmlField(), { target: { value: "<div>\n  <p>Oi</p>\n</div>" } });
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(notify.showSuccess).toHaveBeenCalledWith("Template salvo"));
    expect(notify.showWarning).not.toHaveBeenCalled();
    // Shown again as it was typed: the saved HTML, formatted.
    expect(htmlField().value).toBe("<div>\n  <p>Oi</p>\n</div>");
  });

  it("keeps Enviar teste and Excluir in the menu beside the close button", async () => {
    await render(TEMPLATE);
    expect(screen.queryByRole("button", { name: "Enviar teste para mim" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Mais ações do template" }));
    expect(await screen.findByRole("menuitem", { name: "Enviar teste para mim" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: "Excluir" }));
    expect(await screen.findByRole("alertdialog", { hidden: true })).toBeInTheDocument();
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
      }),
    );
  });

  it("sends the saved template to the user without saving again", async () => {
    await render(TEMPLATE);
    await sendTest();
    await waitFor(() => expect(emailTemplates.sendTest).toHaveBeenCalledWith("t-1"));
    expect(emailTemplates.update).not.toHaveBeenCalled();
  });

  it("creates a new template before sending its test", async () => {
    await render();
    await userEvent.type(screen.getByLabelText("Nome"), "Promo");
    await userEvent.type(screen.getByLabelText("Assunto"), "Oferta");
    fireEvent.change(htmlField(), { target: { value: "<p>Oi</p>" } });
    await sendTest();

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
    await sendTest();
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
