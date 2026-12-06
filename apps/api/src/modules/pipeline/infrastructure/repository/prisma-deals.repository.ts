import { injectable } from "tsyringe";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { inTransaction } from "@core/database/transaction";
import { Prisma } from "@generated/prisma/client";
import {
  Deal,
  type DealState,
} from "@modules/pipeline/domain/entity/deal.entity";
import type {
  CreateDealData,
  IDealsRepository,
} from "@modules/pipeline/domain/repository/deals-repository.interface";
import { dealContactNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

const include = { tags: { select: { tag_id: true } } } as const;

type DealRow = Prisma.dealGetPayload<{ include: typeof include }>;

const isPrismaCode = (error: unknown, code: string): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

@injectable()
export class PrismaDealsRepository implements IDealsRepository {
  private toEntity(row: DealRow): Deal {
    return new Deal({
      id: row.id,
      accountId: row.account_id,
      pipelineId: row.pipeline_id,
      stageId: row.stage_id,
      contactId: row.contact_id,
      status: row.status,
      position: row.position,
      stageEnteredAt: row.stage_entered_at,
      reopenStageId: row.reopen_stage_id,
      lostReason: row.lost_reason,
      closedAt: row.closed_at,
      tagIds: row.tags.map((tag) => tag.tag_id),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  async findById(accountId: string, id: string): Promise<Deal | null> {
    try {
      const row = await prisma.deal.findFirst({
        where: { id, account_id: accountId },
        include,
      });
      return row ? this.toEntity(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listByStage(accountId: string, stageId: string): Promise<Deal[]> {
    try {
      const rows = await prisma.deal.findMany({
        where: { account_id: accountId, stage_id: stageId },
        // The column is `COLLATE "C"`: the order of `deal-position`.
        orderBy: { position: "asc" },
        include,
      });
      return rows.map((row) => this.toEntity(row));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async create(accountId: string, data: CreateDealData): Promise<Deal> {
    Deal.assertOpensIn(data.stage);
    try {
      const row = await inTransaction(async (tx) => {
        // The foreign key ignores `deleted_at` and its lock lets the contact
        // be deleted meanwhile, after the trigger `contact_deals` ran: FOR
        // SHARE makes that delete (or merge) wait and take this deal too.
        const live = await tx.$queryRaw<unknown[]>`
          SELECT 1 FROM contact
          WHERE id = ${data.contactId} AND account_id = ${accountId}
            AND deleted_at IS NULL
          FOR SHARE`;
        if (live.length === 0) throw dealContactNotFound();
        return tx.deal.create({
          data: {
            account_id: accountId,
            pipeline_id: data.stage.pipelineId,
            stage_id: data.stage.id,
            contact_id: data.contactId,
            position: data.position,
            // `account_id` of each row comes from the deal's composite key.
            tags: { create: data.tagIds.map((tagId) => ({ tag_id: tagId })) },
          },
          include,
        });
      });
      return this.toEntity(row);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async saveState(
    accountId: string,
    id: string,
    state: DealState,
  ): Promise<Deal | null> {
    try {
      const row = await prisma.deal.update({
        where: { id_account_id: { id, account_id: accountId } },
        data: {
          stage_id: state.stageId,
          status: state.status,
          position: state.position,
          stage_entered_at: state.stageEnteredAt,
          reopen_stage_id: state.reopenStageId,
          lost_reason: state.lostReason,
          closed_at: state.closedAt,
        },
        include,
      });
      return this.toEntity(row);
    } catch (error) {
      if (isPrismaCode(error, "P2025")) return null;
      throw mapPrismaError(error);
    }
  }

  async delete(accountId: string, id: string): Promise<boolean> {
    try {
      const { count } = await prisma.deal.deleteMany({
        where: { id, account_id: accountId },
      });
      return count > 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
