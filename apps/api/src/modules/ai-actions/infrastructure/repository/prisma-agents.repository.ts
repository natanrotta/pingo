import { injectable } from "tsyringe";
import type {
  AgentHears,
  AgentPolicy,
  AgentQueuePauseDTO,
  AgentReachDTO,
  PlatformFeature,
} from "@pingo/shared-types";
import { listAccountAdmins } from "@core/database/account-admins";
import { hasModules } from "@core/database/account-features";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type { agent as PrismaAgent } from "@generated/prisma/client";
import { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import type {
  AccountAdmin,
  CreateAgentData,
  IAgentsRepository,
  UpdateAgentData,
} from "@modules/ai-actions/domain/repository/agents-repository.interface";

const reachColumns = ({
  unassigned,
  pipelineIds,
  deviceIds,
}: AgentReachDTO) => ({
  hears_unassigned: unassigned,
  hears_pipeline_ids: pipelineIds,
  hears_device_ids: deviceIds,
});

@injectable()
export class PrismaAgentsRepository implements IAgentsRepository {
  private toEntity(row: PrismaAgent): Agent {
    return new Agent({
      id: row.id,
      accountId: row.account_id,
      key: row.key,
      name: row.name,
      color: row.color,
      active: row.active,
      source: row.source === "MCP" ? "mcp" : "dashboard",
      policy: (row.policy ?? {}) as Partial<AgentPolicy>,
      responseWebhookUrl: row.response_webhook_url,
      hears: (row.hears ?? {}) as Partial<AgentHears>,
      reach: {
        unassigned: row.hears_unassigned,
        pipelineIds: row.hears_pipeline_ids,
        deviceIds: row.hears_device_ids,
      },
      hearsSince: row.hears_since,
      // Both or none (`agent_queue_pause_chk`).
      queuePaused: row.queue_paused_at && {
        at: row.queue_paused_at,
        reason: row.queue_pause_reason as AgentQueuePauseDTO["reason"],
      },
      confirmsDone: row.confirms_done,
      createdAt: row.created_at,
      deletedAt: row.deleted_at,
    });
  }

  async list(accountId: string): Promise<Agent[]> {
    try {
      const rows = await prisma.agent.findMany({
        where: { account_id: accountId, deleted_at: null },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
      });
      return rows.map((row) => this.toEntity(row));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listTakingWorkInternal(
    accountIds: string[],
    modules: readonly PlatformFeature[],
  ): Promise<Agent[]> {
    if (accountIds.length === 0) return [];
    try {
      const rows = await prisma.agent.findMany({
        where: {
          account_id: { in: accountIds },
          deleted_at: null,
          active: true,
          queue_paused_at: null,
          account: hasModules(...modules),
        },
      });
      return rows.map((row) => this.toEntity(row));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async count(accountId: string): Promise<number> {
    try {
      return await prisma.agent.count({
        where: { account_id: accountId, deleted_at: null },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findById(accountId: string, id: string): Promise<Agent | null> {
    try {
      const row = await prisma.agent.findFirst({
        where: { id, account_id: accountId, deleted_at: null },
      });
      return row ? this.toEntity(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findByKey(accountId: string, key: string): Promise<Agent | null> {
    try {
      const row = await prisma.agent.findFirst({
        where: { key, account_id: accountId, deleted_at: null },
      });
      return row ? this.toEntity(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findManyByIds(accountId: string, ids: string[]): Promise<Agent[]> {
    if (ids.length === 0) return [];
    try {
      const rows = await prisma.agent.findMany({
        where: { id: { in: ids }, account_id: accountId },
      });
      return rows.map((row) => this.toEntity(row));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async create(data: CreateAgentData): Promise<Agent> {
    try {
      const row = await prisma.agent.create({
        data: {
          account_id: data.accountId,
          key: data.key,
          name: data.name,
          color: data.color,
          active: data.active,
          source: data.source === "mcp" ? "MCP" : "DASHBOARD",
          policy: data.policy,
          response_webhook_url: data.responseWebhookUrl,
          hears: data.hears ?? {},
          ...(data.reach && reachColumns(data.reach)),
          confirms_done: data.confirmsDone ?? false,
          hears_since: new Date(),
        },
      });
      return this.toEntity(row);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async update(
    accountId: string,
    id: string,
    data: UpdateAgentData,
    operatorId?: string,
  ): Promise<Agent | null> {
    try {
      const where = { id, account_id: accountId, deleted_at: null };
      const now = new Date();
      return await prisma.$transaction(async (tx) => {
        if (operatorId)
          await tx.$queryRaw`SELECT set_config('pingo.operator',${operatorId},true)`;
        if (data.active === true) {
          await tx.agent.updateMany({
            where: { ...where, active: false },
            data: { hears_since: now },
          });
        }
        if (data.queuePaused === true) {
          await tx.agent.updateMany({
            where: { ...where, queue_paused_at: null },
            data: { queue_paused_at: now, queue_pause_reason: "manual" },
          });
        } else if (data.queuePaused === false) {
          await tx.agent.updateMany({
            where: { ...where, queue_paused_at: { not: null } },
            data: {
              queue_paused_at: null,
              queue_pause_reason: null,
              dead_in_a_row: 0,
              hears_since: now,
            },
          });
        }
        const [row] = await tx.agent.updateManyAndReturn({
          where,
          data: {
            ...(data.name !== undefined && { name: data.name }),
            ...(data.color !== undefined && { color: data.color }),
            ...(data.active !== undefined && { active: data.active }),
            ...(data.policy !== undefined && { policy: data.policy }),
            ...(data.responseWebhookUrl !== undefined && {
              response_webhook_url: data.responseWebhookUrl,
            }),
            ...(data.responseWebhookSecret !== undefined && {
              response_webhook_secret: data.responseWebhookSecret,
            }),
            ...(data.hears !== undefined && { hears: data.hears }),
            ...(data.reach && reachColumns(data.reach)),
            ...(data.confirmsDone !== undefined && {
              confirms_done: data.confirmsDone,
            }),
          },
        });
        if (row && data.responseWebhookSecret !== undefined) {
          await tx.webhook_delivery.updateMany({
            where: { agent_id: id, status: "PENDING" },
            data: {
              claim_id: null,
              next_attempt_at: now,
              last_status_code: null,
              last_error: null,
            },
          });
        }
        return row ? this.toEntity(row) : null;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findWebhookDestination(
    accountId: string,
    id: string,
  ): Promise<{ url: string; sealedSecret: string } | null> {
    try {
      const row = await prisma.agent.findFirst({
        where: {
          id,
          account_id: accountId,
          deleted_at: null,
          active: true,
          queue_paused_at: null,
        },
        select: { response_webhook_url: true, response_webhook_secret: true },
      });
      return row?.response_webhook_url && row.response_webhook_secret
        ? {
            url: row.response_webhook_url,
            sealedSecret: row.response_webhook_secret,
          }
        : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async softDelete(accountId: string, id: string): Promise<boolean> {
    try {
      const { count } = await prisma.agent.updateMany({
        where: { id, account_id: accountId, deleted_at: null },
        data: { deleted_at: new Date(), active: false },
      });
      return count > 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async recordAccepted(accountId: string, id: string): Promise<void> {
    try {
      await prisma.agent.updateMany({
        where: { id, account_id: accountId, dead_in_a_row: { gt: 0 } },
        data: { dead_in_a_row: 0 },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async recordDead(
    accountId: string,
    id: string,
    { gone, max }: { gone: boolean; max: number },
  ): Promise<"failures" | "gone" | null> {
    try {
      const where = { id, account_id: accountId, deleted_at: null };
      const reason = gone ? "gone" : "failures";
      return await prisma.$transaction(async (tx) => {
        await tx.agent.updateMany({
          where,
          data: { dead_in_a_row: { increment: 1 } },
        });
        // Only one can take it from working to paused.
        const { count } = await tx.agent.updateMany({
          where: {
            ...where,
            queue_paused_at: null,
            ...(!gone && { dead_in_a_row: { gte: max } }),
          },
          data: { queue_paused_at: new Date(), queue_pause_reason: reason },
        });
        return count > 0 ? reason : null;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async claimLoopNotices(before: Date): Promise<Agent[]> {
    try {
      const rows = await prisma.agent.updateManyAndReturn({
        where: {
          deleted_at: null,
          active: true,
          queue_paused_at: null,
          // Held now: past `due_at` the brake let it go, and it only waits for
          // the agent to take it.
          works: { some: { status: "held", due_at: { gt: new Date() } } },
          OR: [{ brake_told_at: null }, { brake_told_at: { lt: before } }],
        },
        data: { brake_told_at: new Date() },
      });
      return rows.map((row) => this.toEntity(row));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  listAdmins(accountId: string): Promise<AccountAdmin[]> {
    return listAccountAdmins(accountId);
  }
}
