import type { Request } from "express";

/** `POST /api/email-marketing/templates` and `PATCH …/templates/:id`, exactly. */
const TEMPLATE_WRITE = /^\/api\/email-marketing\/templates(?:\/[^/]+)?\/?$/;

/**
 * The two requests that carry a template, whose body the e-mail marketing
 * router parses itself (up to 1 MB, after the session). `app.ts` leaves them
 * to it; every other request gets the 10 KB parser.
 */
export function isEmailTemplateWrite(
  req: Pick<Request, "method" | "path">,
): boolean {
  const isCreate =
    req.method === "POST" && !/\/templates\/[^/]+/.test(req.path);
  const isUpdate = req.method === "PATCH";
  return (isCreate || isUpdate) && TEMPLATE_WRITE.test(req.path);
}
