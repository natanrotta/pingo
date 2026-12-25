import { ForbiddenError } from "@shared/error";
import { Request, Response } from "express";
import { container } from "tsyringe";
import {
  ACCOUNT_EVENT_TYPES,
  type AccountEventKind,
  accountEventKind,
  type AccountEventType,
  type AccountHistoryDTO,
  type ApiSuccessResponse,
  DEVICE_TYPES,
  type PlatformFeature,
} from "@pingo/shared-types";
import type { ContactHistoryQuery } from "@modules/contacts/application/dto/contact.dto";
import { channelsFor } from "@core/http/middlewares/channel-access";
import { userOrigin } from "@modules/activity/domain/value-object/actor";
import {
  BulkContactsUseCase,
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

const EVENT_READERS = {
  contact: "CONTACTS",
  deal: "PIPELINE",
  chat: "INBOX",
  agent: "AI_ACTIONS",
} as const satisfies Record<AccountEventKind, PlatformFeature>;

/** A line of the history is read by who reads the module it tells about. */
function canReadEvent(req: Request, type: AccountEventType): boolean {
  const seat = req.auth.active;
  if (!seat) return true;
  return (
    seat.features.includes(EVENT_READERS[accountEventKind(type)]) &&
    (!/tagged$/.test(type) || readsTags(seat))
  );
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
    const data = await container.resolve(GetContactHistoryUseCase).execute({
      ...(req.query as ContactHistoryQuery),
      accountId: req.auth.accountId,
      contactId: id,
      types: ACCOUNT_EVENT_TYPES.filter((type) => canReadEvent(req, type)),
      channels: req.auth.active
        ? channelsFor(req.auth.active.features)
        : DEVICE_TYPES,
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
    const data = await container.resolve(BulkContactsUseCase).execute({
      ...contactInput(req),
      accountId: req.auth.accountId,
      origin: userOrigin(req.auth.userId),
    });
    return res.status(200).json({ ok: true, data });
  }
}
