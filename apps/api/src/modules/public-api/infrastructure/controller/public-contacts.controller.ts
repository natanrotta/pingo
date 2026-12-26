import { BulkOperations } from "@modules/bulk/application/bulk-operations";
import { ForbiddenError } from "@shared/error";
import type { Request, Response } from "express";
import { container } from "tsyringe";
import type {
  ImportContactsDTO,
  ListContactsDTO,
  TagContactsDTO,
} from "@modules/contacts/application/dto/contact.dto";
import { ListContactsUseCase } from "@modules/contacts/application/use-case/contacts";
import { ListTagsUseCase } from "@modules/contacts/application/use-case/tags";
import { requireAccess } from "../middleware/api-token-auth.middleware";

/** `/api/v1/contacts` and `/api/v1/tags`: the account's contacts. */
export class PublicContactsController {
  async import(req: Request, res: Response): Promise<Response> {
    const { accountId, tokenId } = requireAccess(req);
    const { contacts } = req.body as ImportContactsDTO;
    if (
      req.apiAuth?.features &&
      !req.apiAuth.features.includes("TAGS") &&
      contacts.some((row) => row.tags?.length)
    )
      throw new ForbiddenError("Tags unavailable");
    const data = await container
      .resolve(BulkOperations)
      .importContacts({ accountId, tokenId }, contacts);
    return res.status(202).json({ ok: true, data });
  }

  async operation(req: Request, res: Response) {
    const { accountId, tokenId } = requireAccess(req);
    const data = await container
      .resolve(BulkOperations)
      .get({ accountId, tokenId }, req.params["id"] as string);
    return res.json({ ok: true, data });
  }

  async list(req: Request, res: Response): Promise<Response> {
    const { accountId } = requireAccess(req);
    const keys = req.apiAuth?.features;
    if (keys && req.body.campaigns && !keys.includes("EMAIL_MARKETING"))
      throw new ForbiddenError("Campaigns unavailable");
    if (keys && req.body.tagIds?.length && !keys.includes("TAGS"))
      throw new ForbiddenError("Tags unavailable");
    const data = await container
      .resolve(ListContactsUseCase)
      .execute({ ...(req.body as ListContactsDTO), accountId });
    if (keys && !keys.includes("TAGS"))
      return res.status(200).json({
        ok: true,
        data: {
          ...data,
          contacts: data.contacts.map((contact) => ({
            ...contact,
            tags: [],
          })),
        },
      });
    return res.status(200).json({ ok: true, data });
  }

  async tag(req: Request, res: Response): Promise<Response> {
    const { accountId } = requireAccess(req);
    const data = await container
      .resolve(BulkOperations)
      .submit(
        { accountId, tokenId: requireAccess(req).tokenId },
        { type: "contacts", input: req.body as TagContactsDTO },
      );
    return res.status(202).json({ ok: true, data });
  }

  async listTags(req: Request, res: Response): Promise<Response> {
    const { accountId } = requireAccess(req);
    const data = await container.resolve(ListTagsUseCase).execute(accountId);
    return res.status(200).json({ ok: true, data });
  }
}
