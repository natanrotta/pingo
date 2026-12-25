import { BulkDealsUseCase } from "@modules/pipeline/application/use-case/deals/bulk-deals.use-case";
import { Request, Response } from "express";
import { container } from "tsyringe";
import type {
  ApiSuccessResponse,
  AssigneeResponseDTO,
  ContactDealDTO,
  DealNoteDTO,
  AccountHistoryDTO,
} from "@pingo/shared-types";
import {
  type AssigneeTarget,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import type { SetDealAssigneeDTO } from "@modules/pipeline/application/dto/deal.dto";
import {
  AddDealNoteUseCase,
  AssignDealUseCase,
  CreateDealUseCase,
  DeleteDealUseCase,
  GetDealHistoryUseCase,
  GetDealUseCase,
  GetPipelineBoardUseCase,
  ImportDealsUseCase,
  ListContactDealsUseCase,
  ListDealsUseCase,
  MoveDealUseCase,
  SetDealTagsUseCase,
  UpdateDealStatusUseCase,
  UpdateDealUseCase,
} from "@modules/pipeline/application/use-case/deals";

/** The deals of a board: its counts, its columns, and each deal. */
export class DealsController {
  async bulk(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(BulkDealsUseCase)
      .execute(
        req.auth.accountId,
        req.params["id"] as string,
        userOrigin(req.auth.userId),
        req.body,
      );
    return res.status(200).json({ ok: true, data });
  }

  async board(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(GetPipelineBoardUseCase)
      .execute({ accountId: req.auth.accountId, id, filter: req.body });
    return res.status(200).json({ ok: true, data });
  }

  async list(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(ListDealsUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId, pipelineId: id });
    return res.status(200).json({ ok: true, data });
  }

  async create(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container.resolve(CreateDealUseCase).execute({
      ...req.body,
      accountId: req.auth.accountId,
      pipelineId: id,
      origin: userOrigin(req.auth.userId),
    });
    return res.status(201).json({ ok: true, data });
  }

  async import(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container.resolve(ImportDealsUseCase).execute({
      ...req.body,
      accountId: req.auth.accountId,
      pipelineId: id,
      origin: userOrigin(req.auth.userId, "import"),
    });
    return res.status(200).json({ ok: true, data });
  }

  async get(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(GetDealUseCase)
      .execute(req.auth.accountId, id);
    return res.status(200).json({ ok: true, data });
  }

  async update(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container.resolve(UpdateDealUseCase).execute({
      ...req.body,
      accountId: req.auth.accountId,
      id,
      origin: userOrigin(req.auth.userId),
    });
    return res.status(200).json({ ok: true, data });
  }

  async updateStatus(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container.resolve(UpdateDealStatusUseCase).execute({
      ...req.body,
      accountId: req.auth.accountId,
      id,
      origin: userOrigin(req.auth.userId),
    });
    return res.status(200).json({ ok: true, data });
  }

  async move(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container.resolve(MoveDealUseCase).execute({
      ...req.body,
      accountId: req.auth.accountId,
      id,
      origin: userOrigin(req.auth.userId),
    });
    return res.status(200).json({ ok: true, data });
  }

  async setTags(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container.resolve(SetDealTagsUseCase).execute({
      ...req.body,
      accountId: req.auth.accountId,
      id,
      origin: userOrigin(req.auth.userId),
    });
    return res.status(200).json({ ok: true, data });
  }

  async delete(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    await container.resolve(DeleteDealUseCase).execute({
      accountId: req.auth.accountId,
      id,
      origin: userOrigin(req.auth.userId),
    });
    return res.status(204).send();
  }

  async setAssignee(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const { userId, accountId } = req.auth;
    const { assignee: wanted } = req.body as SetDealAssigneeDTO;
    const target: AssigneeTarget =
      wanted === null
        ? null
        : wanted.type === "user"
          ? { type: "user", userId }
          : { type: "agent", agentId: wanted.agentId };
    const assignee = await container.resolve(AssignDealUseCase).execute({
      accountId,
      dealId: id,
      assignee: target,
      origin: userOrigin(userId),
    });
    return res.status(200).json({
      ok: true,
      data: { assignee },
    } satisfies ApiSuccessResponse<AssigneeResponseDTO>);
  }

  /** The deals of a contact, in every origin: the contact modal's tab. */
  async listOfContact(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const list = container.resolve(ListContactDealsUseCase);
    const input = { accountId: req.auth.accountId, contactId: id };
    if (req.query?.["paged"] || req.query?.["cursor"]) {
      const before = req.query["cursor"] as unknown as
        { at: Date; id: string; scope: string } | undefined;
      return res.status(200).json({
        ok: true,
        data: await list.page({ ...input, ...(before && { before }) }),
      });
    }
    const data = await list.execute(input);
    return res.status(200).json({
      ok: true,
      data,
    } satisfies ApiSuccessResponse<ContactDealDTO[]>);
  }

  async addNote(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container.resolve(AddDealNoteUseCase).execute({
      ...req.body,
      accountId: req.auth.accountId,
      dealId: id,
      origin: userOrigin(req.auth.userId),
    });
    return res.status(201).json({
      ok: true,
      data,
    } satisfies ApiSuccessResponse<DealNoteDTO>);
  }

  async history(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(GetDealHistoryUseCase)
      .execute({ accountId: req.auth.accountId, dealId: id });
    return res.status(200).json({
      ok: true,
      data,
    } satisfies ApiSuccessResponse<AccountHistoryDTO>);
  }
}
