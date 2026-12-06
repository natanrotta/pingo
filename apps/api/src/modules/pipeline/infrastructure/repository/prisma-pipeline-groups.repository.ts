import { injectable } from "tsyringe";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { inTransaction } from "@core/database/transaction";
import {
  Prisma,
  type pipeline_group as PrismaPipelineGroup,
} from "@generated/prisma/client";
import { PipelineGroup } from "@modules/pipeline/domain/entity/pipeline-group.entity";
import {
  type CreatePipelineGroupData,
  DEFAULT_PIPELINE_GROUP,
  type IPipelineGroupsRepository,
} from "@modules/pipeline/domain/repository/pipeline-groups-repository.interface";
import { pipelineGroupNameTaken } from "@modules/pipeline/domain/value-object/pipeline-errors";

const isNameTaken = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === "P2002";

const ORDER = [
  { is_default: "desc" },
  { position: "asc" },
  { created_at: "asc" },
  { id: "asc" },
] as const satisfies Prisma.pipeline_groupOrderByWithRelationInput[];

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
        orderBy: [...ORDER],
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

  async ensureDefault(accountId: string): Promise<PipelineGroup> {
    try {
      const found = await prisma.pipeline_group.findFirst({
        where: { account_id: accountId, is_default: true },
      });
      if (found) return this.toEntity(found);
      const { name, color, emoji } = DEFAULT_PIPELINE_GROUP;
      // Two first visits at once: one insert wins, `pipeline_group_default_key`
      // turns the other into nothing. A group already named like the default
      // one (`pipeline_group_name_key`) becomes it.
      await prisma.$executeRaw`
        INSERT INTO pipeline_group (account_id, name, color, emoji, is_default, position)
        VALUES (${accountId}, ${name}, ${color}::tag_color, ${emoji}, true, 0)
        ON CONFLICT DO NOTHING`;
      await prisma.$executeRaw`
        UPDATE pipeline_group SET is_default = true, updated_at = now()
        WHERE account_id = ${accountId} AND lower(name) = lower(${name})
          AND NOT EXISTS (
            SELECT 1 FROM pipeline_group
            WHERE account_id = ${accountId} AND is_default)`;
      const row = await prisma.pipeline_group.findFirstOrThrow({
        where: { account_id: accountId, is_default: true },
      });
      return this.toEntity(row);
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
      if (isNameTaken(error)) throw pipelineGroupNameTaken();
      throw mapPrismaError(error);
    }
  }

  async update(
    accountId: string,
    id: string,
    changes: Partial<CreatePipelineGroupData>,
  ): Promise<PipelineGroup | null> {
    try {
      const row = await prisma.pipeline_group.update({
        where: { id_account_id: { id, account_id: accountId } },
        data: changes,
      });
      return this.toEntity(row);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2025"
      ) {
        return null;
      }
      if (isNameTaken(error)) throw pipelineGroupNameTaken();
      throw mapPrismaError(error);
    }
  }

  async delete(
    accountId: string,
    id: string,
    defaultGroupId: string,
  ): Promise<boolean> {
    try {
      return await inTransaction(async (tx) => {
        const [group] = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM pipeline_group
          WHERE id = ${id} AND account_id = ${accountId} AND NOT is_default
            AND id <> ${defaultGroupId}
          FOR UPDATE`;
        if (!group) return false;
        const moving = await tx.pipeline.findMany({
          where: { account_id: accountId, group_id: id },
          orderBy: [{ position: "asc" }, { created_at: "asc" }, { id: "asc" }],
          select: { id: true },
        });
        const last = await tx.pipeline.aggregate({
          where: { account_id: accountId, group_id: defaultGroupId },
          _max: { position: true },
        });
        const start = (last._max.position ?? -1) + 1;
        for (const [index, pipeline] of moving.entries()) {
          await tx.pipeline.update({
            where: { id: pipeline.id },
            data: { group_id: defaultGroupId, position: start + index },
          });
        }
        await tx.pipeline_group.delete({ where: { id } });
        return true;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
