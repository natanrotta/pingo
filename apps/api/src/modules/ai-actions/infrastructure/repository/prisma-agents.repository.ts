import { injectable } from "tsyringe";
import type { AgentPolicy } from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type { agent as PrismaAgent } from "@generated/prisma/client";
import { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import type {
  CreateAgentData,
  IAgentsRepository,
  UpdateAgentData,
} from "@modules/ai-actions/domain/repository/agents-repository.interface";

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
  ): Promise<Agent | null> {
    try {
      const [row] = await prisma.agent.updateManyAndReturn({
        where: { id, account_id: accountId, deleted_at: null },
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
        },
      });
      return row ? this.toEntity(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findWebhookSecret(
    accountId: string,
    id: string,
  ): Promise<string | null> {
    try {
      const row = await prisma.agent.findFirst({
        where: { id, account_id: accountId },
        select: { response_webhook_secret: true },
      });
      return row?.response_webhook_secret ?? null;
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
}
