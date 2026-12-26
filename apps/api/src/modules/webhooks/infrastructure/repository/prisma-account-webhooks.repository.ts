import type { DeliveryClaim } from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";
import { currentClaim, replayable } from "./delivery-claim";
import { injectable } from "tsyringe";
import type {
  AccountEventType,
  AccountWebhookPauseReason,
} from "@pingo/shared-types";
import { listAccountAdmins } from "@core/database/account-admins";
import { hasModules } from "@core/database/account-features";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type { Prisma } from "@generated/prisma/client";
import type { AccountAdmin } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import { AccountWebhook } from "@modules/webhooks/domain/entity/account-webhook.entity";
import type {
  AccountWebhookChange,
  IAccountWebhooksRepository,
  NewAccountWebhook,
} from "@modules/webhooks/domain/repository/account-webhooks-repository.interface";
import type { AccountWebhookWork } from "@modules/webhooks/domain/value-object/delivery-work";

const withFailed = () =>
  ({
    _count: {
      select: {
        deliveries: { where: { status: "DEAD", created_at: replayable() } },
      },
    },
  }) satisfies Prisma.account_webhookInclude;

type Row = Prisma.account_webhookGetPayload<{
  include: ReturnType<typeof withFailed>;
}>;

const toEntity = (row: Row): AccountWebhook =>
  new AccountWebhook({
    id: row.id,
    accountId: row.account_id,
    url: row.url,
    sealedSecret: row.sealed_secret,
    eventTypes: row.event_types as AccountEventType[],
    pipelineIds: row.pipeline_ids,
    listensSince: row.listens_since,
    // `account_webhook_pause_chk`: both, or neither.
    paused: row.paused_at && {
      at: row.paused_at,
      reason: row.pause_reason as AccountWebhookPauseReason,
    },
    failed: row._count.deliveries,
    createdAt: row.created_at,
  });

@injectable()
export class PrismaAccountWebhooksRepository implements IAccountWebhooksRepository {
  async list(accountId: string): Promise<AccountWebhook[]> {
    return this.read({ account_id: accountId });
  }

  async listListening(accountId: string): Promise<AccountWebhook[]> {
    return this.read({
      account_id: accountId,
      paused_at: null,
      account: hasModules("DEVICE_WEBHOOKS"),
    });
  }

  private async read(
    where: Prisma.account_webhookWhereInput,
  ): Promise<AccountWebhook[]> {
    try {
      const rows = await prisma.account_webhook.findMany({
        where,
        include: withFailed(),
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
      });
      return rows.map(toEntity);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findById(
    accountId: string,
    id: string,
  ): Promise<AccountWebhook | null> {
    const [found] = await this.read({ account_id: accountId, id });
    return found ?? null;
  }

  async create(
    data: NewAccountWebhook,
    max: number,
  ): Promise<AccountWebhook | null> {
    try {
      return await prisma.$transaction(async (tx) => {
        // Two at once must not both take the last place.
        await tx.$queryRaw`
          SELECT 1 FROM account WHERE id = ${data.accountId} FOR NO KEY UPDATE`;
        const existing = await tx.account_webhook.count({
          where: { account_id: data.accountId },
        });
        if (existing >= max) return null;
        const row = await tx.account_webhook.create({
          data: {
            id: data.id,
            account_id: data.accountId,
            url: data.url,
            sealed_secret: data.sealedSecret,
            event_types: data.eventTypes,
            pipeline_ids: data.pipelineIds,
            listens_since: new Date(),
          },
          include: withFailed(),
        });
        return toEntity(row);
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async update(
    accountId: string,
    id: string,
    {
      url,
      sealedSecret,
      eventTypes,
      pipelineIds,
      paused,
    }: AccountWebhookChange,
    operatorId?: string,
  ): Promise<AccountWebhook | null> {
    try {
      const where = { account_id: accountId, id };
      await prisma.$transaction(async (tx) => {
        if (operatorId)
          await tx.$queryRaw`SELECT set_config('pingo.operator',${operatorId},true)`;
        await tx.account_webhook.updateMany({
          where,
          data: {
            ...(url !== undefined && { url }),
            ...(sealedSecret !== undefined && { sealed_secret: sealedSecret }),
            ...(eventTypes !== undefined && { event_types: eventTypes }),
            ...(pipelineIds !== undefined && { pipeline_ids: pipelineIds }),
          },
        });
        const now = new Date();
        if (sealedSecret !== undefined) {
          await tx.webhook_delivery.updateMany({
            where: {
              account_webhook_id: id,
              account_webhook: { account_id: accountId },
              status: "PENDING",
            },
            data: {
              claim_id: null,
              next_attempt_at: now,
              last_status_code: null,
              last_error: null,
            },
          });
        }
        if (paused === true) {
          await tx.account_webhook.updateMany({
            where: { ...where, paused_at: null },
            data: { paused_at: now, pause_reason: "manual" },
          });
        } else if (paused === false) {
          await tx.account_webhook.updateMany({
            where: { ...where, paused_at: { not: null } },
            data: {
              paused_at: null,
              pause_reason: null,
              listens_since: now,
              dead_in_a_row: 0,
            },
          });
        }
      });
      return await this.findById(accountId, id);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async delete(
    accountId: string,
    id: string,
    operatorId?: string,
  ): Promise<boolean> {
    try {
      const { count } = await prisma.$transaction(async (tx) => {
        if (operatorId)
          await tx.$queryRaw`SELECT set_config('pingo.operator',${operatorId},true)`;
        return tx.account_webhook.deleteMany({
          where: { account_id: accountId, id },
        });
      });
      return count > 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async recordDelivered(
    { accountId, webhookId }: AccountWebhookWork,
    claim: DeliveryClaim,
    statusCode: number,
  ): Promise<boolean> {
    try {
      return await prisma.$transaction(async (tx) => {
        const { count } = await tx.webhook_delivery.updateMany({
          where: {
            ...currentClaim(claim),
            account_webhook_id: webhookId,
            account_webhook: { account_id: accountId },
          },
          data: {
            status: "DELIVERED",
            last_status_code: statusCode,
            last_error: null,
          },
        });
        if (!count) return false;
        await tx.account_webhook.updateMany({
          where: {
            account_id: accountId,
            id: webhookId,
            dead_in_a_row: { gt: 0 },
          },
          data: { dead_in_a_row: 0 },
        });
        return true;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async recordDead(
    { accountId, webhookId }: AccountWebhookWork,
    { gone, max }: { gone: boolean; max: number },
    claim: DeliveryClaim,
    failure: { error: string; statusCode: number | null },
  ): Promise<"failures" | "gone" | null | false> {
    try {
      const where = { account_id: accountId, id: webhookId };
      const reason = gone ? "gone" : "failures";
      return await prisma.$transaction(async (tx) => {
        const saved = await tx.webhook_delivery.updateMany({
          where: {
            ...currentClaim(claim),
            account_webhook_id: webhookId,
            account_webhook: { account_id: accountId },
          },
          data: {
            status: "DEAD",
            last_status_code: failure.statusCode,
            last_error: failure.error,
          },
        });
        if (!saved.count) return false;

        await tx.account_webhook.updateMany({
          where,
          data: { dead_in_a_row: { increment: 1 } },
        });
        const { count } = await tx.account_webhook.updateMany({
          where: {
            ...where,
            paused_at: null,
            ...(!gone && { dead_in_a_row: { gte: max } }),
          },
          data: { paused_at: new Date(), pause_reason: reason },
        });
        return count > 0 ? reason : null;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  listAdmins(accountId: string): Promise<AccountAdmin[]> {
    return listAccountAdmins(accountId);
  }
}
