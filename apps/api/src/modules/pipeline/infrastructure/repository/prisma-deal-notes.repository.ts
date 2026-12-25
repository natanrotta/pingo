import { injectable } from "tsyringe";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type { Prisma } from "@generated/prisma/client";
import { DealNote } from "@modules/pipeline/domain/entity/deal-note.entity";
import type {
  IDealNotesRepository,
  NewDealNote,
} from "@modules/pipeline/domain/repository/deal-notes-repository.interface";
import { writeDeal } from "./deal-transaction";
import { userAssignee } from "./user-assignee";

const WITH_AUTHOR = {
  author_user: { select: { id: true, name: true, avatar_ref: true } },
  author_agent: { select: { id: true, name: true, color: true } },
} as const satisfies Prisma.deal_noteInclude;

type NoteRow = Prisma.deal_noteGetPayload<{ include: typeof WITH_AUTHOR }>;

const toEntity = (row: NoteRow): DealNote =>
  new DealNote({
    id: row.id,
    dealId: row.deal_id,
    text: row.text,
    author: row.author_agent
      ? { type: "agent", ...row.author_agent }
      : row.author_user && userAssignee(row.author_user),
    createdAt: row.created_at,
  });

@injectable()
export class PrismaDealNotesRepository implements IDealNotesRepository {
  async create(
    accountId: string,
    { dealId, author, text }: NewDealNote,
  ): Promise<DealNote> {
    try {
      const row = await writeDeal((tx) =>
        tx.deal_note.create({
          data: {
            account_id: accountId,
            deal_id: dealId,
            author_user_id: author?.type === "user" ? author.userId : null,
            author_agent_id: author?.type === "agent" ? author.agentId : null,
            text,
          },
          include: WITH_AUTHOR,
        }),
      );
      return toEntity(row);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listByDeals(
    accountId: string,
    dealIds: string[],
    limit: number,
  ): Promise<DealNote[]> {
    if (dealIds.length === 0) return [];
    return this.find(
      { account_id: accountId, deal_id: { in: dealIds } },
      limit,
    );
  }

  async findByIds(
    accountId: string,
    dealId: string,
    ids: string[],
  ): Promise<DealNote[]> {
    if (ids.length === 0) return [];
    return this.find(
      { account_id: accountId, deal_id: dealId, id: { in: ids } },
      ids.length,
    );
  }

  private async find(
    where: Prisma.deal_noteWhereInput,
    take: number,
  ): Promise<DealNote[]> {
    try {
      const rows = await prisma.deal_note.findMany({
        where,
        orderBy: [{ created_at: "desc" }, { id: "asc" }],
        take,
        include: WITH_AUTHOR,
      });
      return rows.map(toEntity);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
