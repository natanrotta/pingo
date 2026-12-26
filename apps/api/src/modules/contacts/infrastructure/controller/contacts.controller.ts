import { BulkOperations } from "@modules/bulk/application/bulk-operations";
import { ForbiddenError } from "@shared/error";
import { Request, Response } from "express";
import { container } from "tsyringe";
import {
  ACCOUNT_EVENT_TYPES,
  type AccountHistoryDTO,
  type ApiSuccessResponse,
  channelsFor,
  DEVICE_TYPES,
  readableEventTypes,
} from "@pingo/shared-types";
import type { ContactHistoryQuery } from "@modules/contacts/application/dto/contact.dto";
import { userOrigin } from "@modules/activity/domain/value-object/actor";
import {
  CreateContactUseCase,
  DeleteContactUseCase,
  GetContactHistoryUseCase,
  GetContactUseCase,
  ListContactsUseCase,
  UpdateContactUseCase,
} from "@modules/contacts/application/use-case/contacts";

type Seat = NonNullable<Request["auth"]["active"]>;

const readsTags = (seat: Seat): boolean =>
  !!seat.tagOptions || seat.features.includes("TAGS");

function contactInput(req: Request) {
  const seat = req.auth.active;
  if (!seat) return req.body;
  if (req.body.campaigns && !seat.features.includes("EMAIL_MARKETING"))
    throw new ForbiddenError("Campaign filters unavailable");
  if (readsTags(seat)) return req.body;
  if (req.body.tagId || req.body.tagIds?.length)
    throw new ForbiddenError("Tag selection unavailable");
  // Preserve existing associations when the editor cannot read them.
  return { ...req.body, tagIds: undefined };
}
function visibleContact<T extends { tags: unknown[] }>(
  req: Request,
  contact: T,
) {
  const seat = req.auth.active;
  return !seat || readsTags(seat) ? contact : { ...contact, tags: [] };
}

/** The account's contacts, in the dashboard. */
export class ContactsController {
  async list(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(ListContactsUseCase)
      .execute({ ...contactInput(req), accountId: req.auth.accountId });
    return res.status(200).json({
      ok: true,
      data: {
        ...data,
        contacts: data.contacts.map((contact) => visibleContact(req, contact)),
      },
    });
  }

  async get(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(GetContactUseCase)
      .execute(req.auth.accountId, id);
    return res.status(200).json({ ok: true, data: visibleContact(req, data) });
  }

  async history(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const seat = req.auth.active;
    const data = await container.resolve(GetContactHistoryUseCase).execute({
      ...(req.query as ContactHistoryQuery),
      accountId: req.auth.accountId,
      contactId: id,
      types: seat
        ? readableEventTypes(seat.features, readsTags(seat))
        : ACCOUNT_EVENT_TYPES,
      channels: seat ? channelsFor(seat.features) : DEVICE_TYPES,
    });
    return res.status(200).json({
      ok: true,
      data,
    } satisfies ApiSuccessResponse<AccountHistoryDTO>);
  }

  async create(req: Request, res: Response): Promise<Response> {
    const data = await container.resolve(CreateContactUseCase).execute({
      ...contactInput(req),
      accountId: req.auth.accountId,
      origin: userOrigin(req.auth.userId),
    });
    return res.status(201).json({ ok: true, data: visibleContact(req, data) });
  }

  async update(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container.resolve(UpdateContactUseCase).execute({
      ...contactInput(req),
      accountId: req.auth.accountId,
      id,
      origin: userOrigin(req.auth.userId),
    });
    return res.status(200).json({ ok: true, data: visibleContact(req, data) });
  }

  async delete(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    await container
      .resolve(DeleteContactUseCase)
      .execute(req.auth.accountId, id, userOrigin(req.auth.userId));
    return res.status(204).send();
  }

  async bulk(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(BulkOperations)
      .submit(
        { accountId: req.auth.accountId, userId: req.auth.userId },
        { type: "contacts", input: contactInput(req) },
      );
    return res.status(202).json({ ok: true, data });
  }
}
