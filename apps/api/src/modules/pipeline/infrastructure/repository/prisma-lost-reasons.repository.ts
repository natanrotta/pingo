import { injectable } from "tsyringe";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import {
  Prisma,
  type deal_lost_reason as PrismaLostReason,
} from "@generated/prisma/client";
import { LostReason } from "@modules/pipeline/domain/entity/lost-reason.entity";
import type {
  ILostReasonsRepository,
  LostReasonPage,
  LostReasonPageQuery,
} from "@modules/pipeline/domain/repository/lost-reasons-repository.interface";
import { likeLiteral } from "@shared/util/search-terms";

const isLabelTaken = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === "P2002";

@injectable()
export class PrismaLostReasonsRepository implements ILostReasonsRepository {
  private toEntity(row: PrismaLostReason): LostReason {
    return new LostReason({
      id: row.id,
      accountId: row.account_id,
      label: row.label,
    });
  }

  async list(
    accountId: string,
    { search, after, limit }: LostReasonPageQuery,
  ): Promise<LostReasonPage> {
    try {
      // `(account_id, label)` index; the order and the keyset compare with
      // the same collation, so a page never skips or repeats a row.
      const rows = await prisma.deal_lost_reason.findMany({
        where: {
          account_id: accountId,
          deleted_at: null,
          ...(search
            ? { label: { contains: likeLiteral(search), mode: "insensitive" } }
            : {}),
          ...(after
            ? {
                OR: [
                  { label: { gt: after.label } },
                  { label: after.label, id: { gt: after.id } },
                ],
              }
            : {}),
        },
        orderBy: [{ label: "asc" }, { id: "asc" }],
        take: limit + 1,
      });
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      return {
        reasons: page.map((row) => this.toEntity(row)),
        next:
          rows.length > limit && last
            ? { label: last.label, id: last.id }
            : null,
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findById(accountId: string, id: string): Promise<LostReason | null> {
    try {
      const row = await prisma.deal_lost_reason.findFirst({
        where: { id, account_id: accountId, deleted_at: null },
      });
      return row ? this.toEntity(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  private async findByLabel(
    accountId: string,
    label: string,
  ): Promise<PrismaLostReason | null> {
    // The same expression as `deal_lost_reason_label_key`.
    const [row] = await prisma.$queryRaw<PrismaLostReason[]>`
      SELECT * FROM deal_lost_reason
      WHERE account_id = ${accountId} AND deleted_at IS NULL
        AND lower(label) = lower(${label})
      LIMIT 1`;
    return row ?? null;
  }

  async findOrCreate(
    accountId: string,
    label: string,
  ): Promise<{ reason: LostReason; created: boolean }> {
    try {
      const found = await this.findByLabel(accountId, label);
      if (found) return { reason: this.toEntity(found), created: false };
      try {
        const row = await prisma.deal_lost_reason.create({
          data: { account_id: accountId, label },
        });
        return { reason: this.toEntity(row), created: true };
      } catch (error) {
        // Another request made the same label meanwhile: answer theirs.
        if (!isLabelTaken(error)) throw error;
        const winner = await this.findByLabel(accountId, label);
        if (!winner) throw error;
        return { reason: this.toEntity(winner), created: false };
      }
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
