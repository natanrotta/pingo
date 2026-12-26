import { injectable } from "tsyringe";
import type {
  AssigneeDTO,
  PipelineWebhookFieldMapDTO,
} from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type {
  Prisma,
  pipeline_webhook as PrismaPipelineWebhook,
} from "@generated/prisma/client";
import type { AssigneeTarget } from "@modules/activity/domain/value-object/actor";
import {
  PipelineWebhook,
  type PipelineWebhookConfig,
  webhookLineOf,
} from "@modules/pipeline/domain/entity/pipeline-webhook.entity";
import type {
  IPipelineWebhooksRepository,
  NewPipelineWebhookData,
  PipelineWebhookData,
  PipelineWebhookReceipt,
} from "@modules/pipeline/domain/repository/pipeline-webhooks-repository.interface";
import { pipelineWebhookLimit } from "@modules/pipeline/domain/value-object/pipeline-errors";
import { userAssignee } from "./user-assignee";

/** `field_map` as written by `toColumns`; a line of another shape is
 *  skipped rather than trusted. */
const fieldsOf = (value: Prisma.JsonValue): PipelineWebhookFieldMapDTO[] =>
  Array.isArray(value)
    ? value.flatMap((line) => webhookLineOf(line) ?? [])
    : [];

const targetOf = (row: PrismaPipelineWebhook): AssigneeTarget =>
  row.assignee_agent_id
    ? { type: "agent", agentId: row.assignee_agent_id }
    : row.assignee_user_id
      ? { type: "user", userId: row.assignee_user_id }
      : null;

const configOf = (row: PrismaPipelineWebhook): PipelineWebhookConfig => ({
  id: row.id,
  accountId: row.account_id,
  pipelineId: row.pipeline_id,
  publicId: row.public_id,
  name: row.name,
  mode: row.mode,
  stageId: row.stage_id,
  fields: fieldsOf(row.field_map),
  contactTagIds: row.contact_tag_ids,
  dealTagIds: row.deal_tag_ids,
  reuseContact: row.reuse_contact,
  isActive: row.is_active,
  assignee: targetOf(row),
  sealedToken: row.sealed_token,
});

/** With who gets its leads, and whether it still can. */
const include = (accountId: string) =>
  ({
    assignee_agent: {
      select: {
        id: true,
        name: true,
        color: true,
        active: true,
        deleted_at: true,
      },
    },
    assignee_user: {
      select: {
        id: true,
        name: true,
        avatar_ref: true,
        status: true,
        deleted_at: true,
        memberships: {
          where: { account_id: accountId, deleted_at: null },
          select: { id: true },
        },
      },
    },
  }) satisfies Prisma.pipeline_webhookInclude;

type WebhookRow = Prisma.pipeline_webhookGetPayload<{
  include: ReturnType<typeof include>;
}>;

const assigneeOf = ({
  assignee_agent: agent,
  assignee_user: user,
}: WebhookRow): { assignee: AssigneeDTO | null; isAvailable: boolean } => {
  if (agent) {
    const { id, name, color, active, deleted_at } = agent;
    return {
      assignee: { type: "agent", id, name, color },
      isAvailable: active && deleted_at === null,
    };
  }
  if (!user) return { assignee: null, isAvailable: true };
  return {
    assignee: userAssignee(user),
    isAvailable:
      user.status === "ACTIVE" &&
      user.deleted_at === null &&
      user.memberships.length > 0,
  };
};

const toEntity = (row: WebhookRow): PipelineWebhook => {
  const { assignee, isAvailable } = assigneeOf(row);
  return new PipelineWebhook({
    ...configOf(row),
    assignee,
    isAssigneeAvailable: isAvailable,
    receivedCount: row.received_count,
    lastReceivedAt: row.last_received_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
};

const toColumns = (data: PipelineWebhookData) => ({
  pipeline_id: data.pipelineId,
  name: data.name,
  mode: data.mode,
  stage_id: data.stageId,
  field_map: data.fields.map((line) => ({ ...line })),
  contact_tag_ids: data.contactTagIds,
  deal_tag_ids: data.dealTagIds,
  reuse_contact: data.reuseContact,
  sealed_token: data.sealedToken,
});

/** The pipeline, locked against the other saves of its webhooks, and room
 *  for one more (`except` is the webhook moving in). False when the pipeline
 *  is not the account's. */
async function makeRoom(
  tx: Prisma.TransactionClient,
  accountId: string,
  pipelineId: string,
  max: number,
  except?: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<unknown[]>`
    SELECT 1 FROM pipeline
    WHERE id = ${pipelineId} AND account_id = ${accountId}
    FOR NO KEY UPDATE`;
  if (rows.length === 0) return false;
  const count = await tx.pipeline_webhook.count({
    where: {
      account_id: accountId,
      pipeline_id: pipelineId,
      ...(except ? { id: { not: except } } : {}),
    },
  });
  if (count >= max) throw pipelineWebhookLimit();
  return true;
}

@injectable()
export class PrismaPipelineWebhooksRepository implements IPipelineWebhooksRepository {
  async listByPipeline(
    accountId: string,
    pipelineId: string,
  ): Promise<PipelineWebhook[]> {
    try {
      const rows = await prisma.pipeline_webhook.findMany({
        where: { account_id: accountId, pipeline_id: pipelineId },
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        include: include(accountId),
      });
      return rows.map(toEntity);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findById(
    accountId: string,
    id: string,
  ): Promise<PipelineWebhook | null> {
    try {
      const row = await prisma.pipeline_webhook.findFirst({
        where: { id, account_id: accountId },
        include: include(accountId),
      });
      return row ? toEntity(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async create(
    accountId: string,
    data: NewPipelineWebhookData,
    max: number,
  ): Promise<PipelineWebhook | null> {
    try {
      return await prisma.$transaction(async (tx) => {
        if (!(await makeRoom(tx, accountId, data.pipelineId, max))) {
          return null;
        }
        const row = await tx.pipeline_webhook.create({
          data: {
            ...toColumns(data),
            account_id: accountId,
            public_id: data.publicId,
          },
          include: include(accountId),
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
    data: PipelineWebhookData,
    max: number,
  ): Promise<PipelineWebhook | null> {
    try {
      return await prisma.$transaction(async (tx) => {
        const current = await tx.pipeline_webhook.findFirst({
          where: { id, account_id: accountId },
          select: { pipeline_id: true },
        });
        if (!current) return null;
        if (
          current.pipeline_id !== data.pipelineId &&
          !(await makeRoom(tx, accountId, data.pipelineId, max, id))
        ) {
          return null;
        }
        const { count } = await tx.pipeline_webhook.updateMany({
          where: { id, account_id: accountId },
          data: toColumns(data),
        });
        if (count === 0) return null;
        const row = await tx.pipeline_webhook.findFirst({
          where: { id, account_id: accountId },
          include: include(accountId),
        });
        return row ? toEntity(row) : null;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async setActive(
    accountId: string,
    id: string,
    isActive: boolean,
  ): Promise<PipelineWebhook | null> {
    try {
      const { count } = await prisma.pipeline_webhook.updateMany({
        where: { id, account_id: accountId },
        data: { is_active: isActive },
      });
      if (count === 0) return null;
      return await this.findById(accountId, id);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async setAssignee(
    accountId: string,
    id: string,
    assignee: AssigneeTarget,
  ): Promise<PipelineWebhook | null> {
    try {
      const { count } = await prisma.pipeline_webhook.updateMany({
        where: { id, account_id: accountId },
        data: {
          assignee_user_id: assignee?.type === "user" ? assignee.userId : null,
          assignee_agent_id:
            assignee?.type === "agent" ? assignee.agentId : null,
        },
      });
      return count === 0 ? null : await this.findById(accountId, id);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async delete(accountId: string, id: string): Promise<PipelineWebhook | null> {
    try {
      const where = { id, account_id: accountId };
      const row = await prisma.pipeline_webhook.findFirst({
        where,
        include: include(accountId),
      });
      if (!row) return null;
      const { count } = await prisma.pipeline_webhook.deleteMany({ where });
      return count > 0 ? toEntity(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findConfigInternal(
    publicId: string,
  ): Promise<PipelineWebhookConfig | null> {
    try {
      const row = await prisma.pipeline_webhook.findUnique({
        where: { public_id: publicId },
      });
      return row ? configOf(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async recordReceiptInternal(
    publicId: string,
    at: Date,
  ): Promise<PipelineWebhookReceipt> {
    try {
      // Raw, so `updated_at` (the form's last change) stays as it is.
      const count = await prisma.$executeRaw`
        UPDATE pipeline_webhook
        SET received_count = received_count + 1, last_received_at = ${at}
        WHERE public_id = ${publicId} AND is_active AND
 (SELECT count(*) FROM account_feature f WHERE f.account_id=pipeline_webhook.account_id AND f.key IN ('PIPELINE','PIPELINE_WEBHOOKS','CONTACTS'))=3`;
      if (count > 0) return "recorded";
      const row = await prisma.pipeline_webhook.findUnique({
        where: { public_id: publicId },
        select: { is_active: true },
      });
      return row ? "paused" : "gone";
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
