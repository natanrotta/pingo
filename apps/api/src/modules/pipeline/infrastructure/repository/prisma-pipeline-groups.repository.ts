import { injectable } from "tsyringe";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import {
  Prisma,
  type pipeline_group as PrismaPipelineGroup,
} from "@generated/prisma/client";
import { PipelineGroup } from "@modules/pipeline/domain/entity/pipeline-group.entity";
import type {
  CreatePipelineGroupData,
  IPipelineGroupsRepository,
} from "@modules/pipeline/domain/repository/pipeline-groups-repository.interface";
import { pipelineGroupNameTaken } from "@modules/pipeline/domain/value-object/pipeline-errors";

@injectable()
export class PrismaPipelineGroupsRepository implements IPipelineGroupsRepository {
  private toEntity(row: PrismaPipelineGroup): PipelineGroup {
    return new PipelineGroup({
      id: row.id,
      accountId: row.account_id,
      name: row.name,
      color: row.color,
      emoji: row.emoji,
      isDefault: row.is_default,
      position: row.position,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  async list(accountId: string): Promise<PipelineGroup[]> {
    try {
      const rows = await prisma.pipeline_group.findMany({
        where: { account_id: accountId },
        orderBy: [{ position: "asc" }, { created_at: "asc" }],
      });
      return rows.map((row) => this.toEntity(row));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findById(accountId: string, id: string): Promise<PipelineGroup | null> {
    try {
      const row = await prisma.pipeline_group.findFirst({
        where: { id, account_id: accountId },
      });
      return row ? this.toEntity(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async create(
    accountId: string,
    data: CreatePipelineGroupData,
  ): Promise<PipelineGroup> {
    try {
      const last = await prisma.pipeline_group.aggregate({
        where: { account_id: accountId },
        _max: { position: true },
      });
      const row = await prisma.pipeline_group.create({
        data: {
          account_id: accountId,
          ...data,
          position: (last._max.position ?? -1) + 1,
        },
      });
      return this.toEntity(row);
    } catch (error) {
      // `pipeline_group_name_key` is the only unique a new group can break.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw pipelineGroupNameTaken();
      }
      throw mapPrismaError(error);
    }
  }
}
