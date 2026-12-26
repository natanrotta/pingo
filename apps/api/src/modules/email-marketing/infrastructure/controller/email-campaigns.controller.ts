import { Request, Response } from "express";
import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import type { EmailCampaignStatus } from "@pingo/shared-types";
import { userOrigin } from "@modules/activity/domain/value-object/actor";
import type { ListEmailRecipientsQuery } from "@modules/email-marketing/application/dto/email-campaign.dto";
import {
  CancelEmailCampaignUseCase,
  CreateEmailCampaignUseCase,
  GetEmailCampaignUseCase,
  GetEmailQuotaUseCase,
  ListContactEmailsUseCase,
  ListEmailCampaignRecipientsUseCase,
  ListEmailCampaignsUseCase,
  PauseEmailCampaignUseCase,
  PreviewEmailAudienceUseCase,
  ResumeEmailCampaignUseCase,
  ScheduleEmailCampaignUseCase,
  StartEmailCampaignUseCase,
  UnscheduleEmailCampaignUseCase,
  UpdateEmailCampaignUseCase,
} from "@modules/email-marketing/application/use-case/campaigns";

type CampaignAction =
  "start" | "schedule" | "unschedule" | "pause" | "resume" | "cancel";

/** Who changed a campaign's sending, and how: ids only. */
function logAction(req: Request, campaignId: string, action: CampaignAction) {
  container.resolve<ILoggerProvider>(DI_TOKENS.LoggerProvider).info(
    {
      accountId: req.auth.accountId,
      userId: req.auth.userId,
      campaignId,
      action,
    },
    "e-mail campaign action",
  );
}

/** The account's campaigns and the day's quota. Every call is the session's
 *  account; the body never chooses it. */
export class EmailCampaignsController {
  async quota(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(GetEmailQuotaUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }

  async list(req: Request, res: Response): Promise<Response> {
    const { status } = req.query as { status?: EmailCampaignStatus };
    const data = await container
      .resolve(ListEmailCampaignsUseCase)
      .execute(req.auth.accountId, { status });
    return res.status(200).json({ ok: true, data });
  }

  async create(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(CreateEmailCampaignUseCase)
      .execute(req.auth.accountId, req.body, userOrigin(req.auth.userId));
    return res.status(201).json({ ok: true, data });
  }

  async preview(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(PreviewEmailAudienceUseCase)
      .execute(req.auth.accountId, req.body);
    return res.status(200).json({ ok: true, data });
  }

  async get(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(GetEmailCampaignUseCase)
      .execute(req.auth.accountId, id);
    return res.status(200).json({ ok: true, data });
  }

  async update(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(UpdateEmailCampaignUseCase)
      .execute(req.auth.accountId, id, req.body);
    return res.status(200).json({ ok: true, data });
  }

  async recipients(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(ListEmailCampaignRecipientsUseCase)
      .execute(
        req.auth.accountId,
        id,
        req.query as unknown as ListEmailRecipientsQuery,
      );
    return res.status(200).json({ ok: true, data });
  }

  async contactEmails(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(ListContactEmailsUseCase)
      .execute(req.auth.accountId, id);
    return res.status(200).json({ ok: true, data });
  }

  async start(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(StartEmailCampaignUseCase)
      .execute(req.auth.accountId, id, userOrigin(req.auth.userId));
    logAction(req, id, "start");
    return res.status(200).json({ ok: true, data });
  }

  async schedule(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const { scheduledAt } = req.body as { scheduledAt: Date };
    const data = await container
      .resolve(ScheduleEmailCampaignUseCase)
      .execute(req.auth.accountId, id, scheduledAt);
    logAction(req, id, "schedule");
    return res.status(200).json({ ok: true, data });
  }

  async unschedule(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(UnscheduleEmailCampaignUseCase)
      .execute(req.auth.accountId, id);
    logAction(req, id, "unschedule");
    return res.status(200).json({ ok: true, data });
  }

  async pause(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(PauseEmailCampaignUseCase)
      .execute(req.auth.accountId, id, userOrigin(req.auth.userId));
    logAction(req, id, "pause");
    return res.status(200).json({ ok: true, data });
  }

  async resume(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(ResumeEmailCampaignUseCase)
      .execute(req.auth.accountId, id, userOrigin(req.auth.userId));
    logAction(req, id, "resume");
    return res.status(200).json({ ok: true, data });
  }

  async cancel(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(CancelEmailCampaignUseCase)
      .execute(req.auth.accountId, id);
    logAction(req, id, "cancel");
    return res.status(200).json({ ok: true, data });
  }
}
