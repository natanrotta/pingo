import type { Request, Response } from "express";
import { container } from "tsyringe";
import { UnsubscribeEmailRecipientUseCase } from "@modules/email-marketing/application/use-case/unsubscribe";

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);

/** A small page of its own: no script, the API's CSP. The sender's name is
 *  the account's data: escaped. */
export function unsubscribePage(title: string, body: string): string {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><style>body{margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b}main{max-width:440px;margin:64px auto;padding:32px;background:#fff;border-radius:12px;text-align:center}h1{font-size:20px;margin:0 0 12px}p{font-size:15px;line-height:22px;color:#52525b;margin:0 0 24px}button{background:#18181b;color:#fff;border:0;border-radius:8px;padding:12px 20px;font-size:15px;cursor:pointer}</style></head><body><main>${body}</main></body></html>`;
}

/** "de <remetente>", or "deste remetente" once disconnected. */
const fromSender = (fromName: string | null): string =>
  fromName ? `de ${escapeHtml(fromName)}` : "deste remetente";

const send = (res: Response, status: number, html: string): Response =>
  res
    .status(status)
    .set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" })
    .type("html")
    .send(html);

const INVALID = unsubscribePage(
  "Link inválido",
  "<h1>Link inválido</h1><p>Este link de descadastro não é válido.</p>",
);

/** `GET|POST /api/email/unsubscribe/:token`: public, no session. */
export class EmailUnsubscribeController {
  /** The confirmation page; it changes nothing. */
  async page(req: Request, res: Response): Promise<Response> {
    const { token } = req.params as { token: string };
    const target = await container
      .resolve(UnsubscribeEmailRecipientUseCase)
      .find(token);
    if (!target) return send(res, 404, INVALID);
    const sender = fromSender(target.fromName);
    return send(
      res,
      200,
      unsubscribePage(
        "Descadastrar",
        `<h1>Descadastrar</h1><p>Você não vai mais receber e-mails ${sender}.</p><form method="post"><input type="hidden" name="confirm" value="1"><button type="submit">Confirmar descadastro</button></form>`,
      ),
    );
  }

  /** The page's button (a page that says it is done) or a mail client's
   *  one-click POST (204). */
  async unsubscribe(req: Request, res: Response): Promise<Response> {
    const { token } = req.params as { token: string };
    const done = await container
      .resolve(UnsubscribeEmailRecipientUseCase)
      .execute(token);
    const fromPage =
      (req.body as { confirm?: unknown } | undefined)?.confirm === "1";
    if (!done)
      return fromPage ? send(res, 404, INVALID) : res.status(404).end();
    if (!fromPage) return res.status(204).end();
    return send(
      res,
      200,
      unsubscribePage(
        "Descadastro feito",
        `<h1>Pronto</h1><p>Você não vai mais receber e-mails ${fromSender(done.fromName)}.</p>`,
      ),
    );
  }
}
