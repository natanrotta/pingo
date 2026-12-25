import { injectable } from "tsyringe";
import type { AssigneeDTO } from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type { AssigneeTarget } from "@modules/activity/domain/value-object/actor";
import type { ILeadAssigneesRepository } from "@modules/pipeline/domain/repository/lead-assignees-repository.interface";
import { userAssignee } from "./user-assignee";

const liveAgents = (accountId: string) => ({
  account_id: accountId,
  active: true,
  deleted_at: null,
});

const liveMembers = (accountId: string) => ({
  account_id: accountId,
  deleted_at: null,
  user: { status: "ACTIVE" as const, deleted_at: null },
});

@injectable()
export class PrismaLeadAssigneesRepository implements ILeadAssigneesRepository {
  async list(accountId: string): Promise<AssigneeDTO[]> {
    try {
      const [agents, members] = await Promise.all([
        prisma.agent.findMany({
          where: liveAgents(accountId),
          select: { id: true, name: true, color: true },
          orderBy: [{ name: "asc" }, { id: "asc" }],
        }),
        prisma.account_membership.findMany({
          where: liveMembers(accountId),
          select: {
            user: { select: { id: true, name: true, avatar_ref: true } },
          },
          orderBy: [{ user: { name: "asc" } }, { user_id: "asc" }],
        }),
      ]);
      return [
        ...agents.map((agent) => ({ type: "agent" as const, ...agent })),
        ...members.map(({ user }) => userAssignee(user)),
      ];
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async isAvailable(
    accountId: string,
    target: NonNullable<AssigneeTarget>,
  ): Promise<boolean> {
    try {
      const count =
        target.type === "agent"
          ? await prisma.agent.count({
              where: { ...liveAgents(accountId), id: target.agentId },
            })
          : await prisma.account_membership.count({
              where: { ...liveMembers(accountId), user_id: target.userId },
            });
      return count > 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
