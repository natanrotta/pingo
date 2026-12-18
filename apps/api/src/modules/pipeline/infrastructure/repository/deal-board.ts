import { bounded } from "@core/database/bounded-read";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { Prisma } from "@generated/prisma/client";
import { containsPattern } from "@shared/util/search-terms";
import type {
  DealFilter,
  DealBoardCounts,
} from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { Deal } from "@modules/pipeline/domain/entity/deal.entity";
const PHONE_LIKE = /^[\d\s+().-]+$/;
/** The deals of the pipeline that match: the contact's trigrams of
 *  `contact_search_idx` and `phone_search_idx` (the same expressions as
 *  the contacts' search), any tag of the contact or of the deal. */
export function filterSql(
  accountId: string,
  pipelineId: string,
  filter: DealFilter,
): Prisma.Sql {
  const term = filter.search?.trim();
  const digits = term && PHONE_LIKE.test(term) ? term.replace(/\D/g, "") : "";
  const search = term
    ? Prisma.sql`AND EXISTS (SELECT 1 FROM contact c
          WHERE c.id = d.contact_id AND c.account_id = d.account_id
            AND (contact_search_text(c.name, c.email) LIKE ${containsPattern(term)}
            ${
              digits
                ? Prisma.sql`OR EXISTS (SELECT 1 FROM phone p
                    WHERE p.id = c.phone_id AND p.e164 LIKE ${containsPattern(digits)})`
                : Prisma.empty
            }))`
    : Prisma.empty;
  const tagIds = filter.tagIds ?? [];
  const tags =
    tagIds.length > 0
      ? Prisma.sql`AND (EXISTS (SELECT 1 FROM deal_tag dt
              WHERE dt.deal_id = d.id AND dt.tag_id = ANY(${tagIds}::text[]))
            OR EXISTS (SELECT 1 FROM contact_tag ct
              WHERE ct.contact_id = d.contact_id AND ct.tag_id = ANY(${tagIds}::text[])))`
      : Prisma.empty;
  const statuses = filter.statuses ?? [];
  const status =
    statuses.length > 0
      ? Prisma.sql`AND d.status::text = ANY(${statuses}::text[])`
      : Prisma.empty;
  const { assignee } = filter;
  const owner =
    assignee === undefined
      ? Prisma.empty
      : assignee === "user"
        ? Prisma.sql`AND d.assignee_user_id IS NOT NULL`
        : assignee === "none"
          ? Prisma.sql`AND d.assignee_user_id IS NULL AND d.assignee_agent_id IS NULL`
          : Prisma.sql`AND d.assignee_agent_id = ${assignee.agentId}`;
  const contact = filter.contactId
    ? Prisma.sql`AND d.contact_id = ${filter.contactId}`
    : Prisma.empty;
  const stopped = filter.enteredBefore
    ? Prisma.sql`AND d.stage_entered_at <= ${filter.enteredBefore}`
    : Prisma.empty;
  return Prisma.sql`d.account_id = ${accountId} AND d.pipeline_id = ${pipelineId}
      ${status} ${owner} ${contact} ${stopped} ${tags} ${search}`;
}

export async function board(
  accountId: string,
  pipelineId: string,
  filter: DealFilter,
): Promise<DealBoardCounts> {
  const where = filterSql(accountId, pipelineId, filter);
  try {
    const rows = await bounded(
      (tx) => tx.$queryRaw<
        { stage_id: string; status: Deal["status"]; count: number }[]
      >`
          SELECT d.stage_id, d.status, count(*)::int AS count FROM deal d
          WHERE ${where}
          GROUP BY d.stage_id, d.status`,
    );
    const counts: DealBoardCounts = {
      byStage: new Map(),
      open: 0,
      won: 0,
      lost: 0,
    };
    for (const { stage_id, status, count } of rows) {
      counts.byStage.set(stage_id, (counts.byStage.get(stage_id) ?? 0) + count);
      if (status === "OPEN") counts.open += count;
      else if (status === "WON") counts.won += count;
      else counts.lost += count;
    }
    return counts;
  } catch (error) {
    throw mapPrismaError(error);
  }
}
