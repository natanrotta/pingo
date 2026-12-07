import { Request, Response } from "express";
import { container } from "tsyringe";
import type { ListContactImportsDTO } from "@modules/contacts/application/dto/contact-import.dto";
import {
  CancelContactImportUseCase,
  CreateContactImportUseCase,
  DeleteContactImportUseCase,
  GetActiveContactImportUseCase,
  GetContactImportUseCase,
  ListContactImportsUseCase,
  StartContactImportUseCase,
} from "@modules/contacts/application/use-case/imports";
import { BadRequestError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

/** The imports of contacts from a CSV file. */
export class ContactImportsController {
  /** The file (multipart `file`) waits for its mapping. */
  async create(req: Request, res: Response): Promise<Response> {
    const file = req.file;
    if (!file) {
      throw new BadRequestError(
        "A CSV file is required",
        undefined,
        ErrorCodes.FILE_REQUIRED,
      );
    }
    const data = await container.resolve(CreateContactImportUseCase).execute({
      accountId: req.auth.accountId,
      fileName: file.originalname,
      file: file.buffer,
    });
    return res.status(201).json({ ok: true, data });
  }

  async start(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container.resolve(StartContactImportUseCase).execute({
      accountId: req.auth.accountId,
      id,
      mapping: req.body.mapping,
    });
    return res.status(200).json({ ok: true, data });
  }

  async active(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(GetActiveContactImportUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }

  async list(req: Request, res: Response): Promise<Response> {
    const data = await container.resolve(ListContactImportsUseCase).execute({
      ...(req.query as unknown as ListContactImportsDTO),
      accountId: req.auth.accountId,
    });
    return res.status(200).json({ ok: true, data });
  }

  async get(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(GetContactImportUseCase)
      .execute(req.auth.accountId, id);
    return res.status(200).json({ ok: true, data });
  }

  async cancel(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(CancelContactImportUseCase)
      .execute(req.auth.accountId, id);
    return res.status(200).json({ ok: true, data });
  }

  async delete(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    await container
      .resolve(DeleteContactImportUseCase)
      .execute(req.auth.accountId, id);
    return res.status(204).send();
  }
}
