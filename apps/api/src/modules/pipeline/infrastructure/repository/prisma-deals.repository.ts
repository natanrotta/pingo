import { MAX_DEAL_TAGS } from "@pingo/shared-types";
import { ConflictError } from "@shared/error";
import { lockAssignee, lockMember } from "@core/database/active-member";
import { releaseDeals } from "@core/database/release-work";
import { bounded } from "@core/database/bounded-read";
import { board, filterSql } from "./deal-board";
import type { ContactDealDTO } from "@pingo/shared-types";
import { injectable } from "tsyringe";
import type { AssigneeDTO, AvatarRef } from "@pingo/shared-types";
import { replaceCustomFields } from "@core/database/custom-field-tables";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { writeDeal, dealClient } from "./deal-transaction";
import { Prisma } from "@generated/prisma/client";
import type {
  AssigneeTarget,
  ChangeOrigin,
} from "@modules/activity/domain/value-object/actor";
import {
  Deal,
  lostReasonFor,
} from "@modules/pipeline/domain/entity/deal.entity";
import type { PipelineStage } from "@modules/pipeline/domain/entity/pipeline-stage.entity";
import type {
  DealChange,
  CreateDealData,
  DealAssignment,
  DealCard,
  DealColumnPage,
  DealColumnQuery,
  DealPlace,
  DealTagsChange,
  DealsReport,
  IDealsRepository,
  ImportedDeal,
  StalledDeal,
  UpdateDealData,
} from "@modules/pipeline/domain/repository/deals-repository.interface";
import { sortsByPosition } from "@modules/pipeline/domain/value-object/deal-cursor";
import {
  isPositionTooLong,
  positionBetween,
  positionsBetween,
} from "@modules/pipeline/domain/value-object/deal-position";
import {
  assigneeUserNotFound,
  dealContactNotFound,
  dealStatusStageMismatch,
  pipelineStageNotFound,
} from "@modules/pipeline/domain/value-object/pipeline-errors";

import { pipelineStageToEntity } from "./prisma-pipeline-stages.repository";
import { userAssignee } from "./user-assignee";

// The assignee by its own foreign keys. An agent is only soft-deleted, so a
// deleted one still has its name.
const include = {
  tags: { select: { tag_id: true } },
  assignee_user: { select: { id: true, name: true, avatar_ref: true } },
  assignee_agent: { select: { id: true, name: true, color: true } },
} as const;

type DealRow = Prisma.dealGetPayload<{ include: typeof include }>;

const tagSelect = {
  select: { tag: { select: { id: true, label: true, color: true } } },
} as const;

const cardInclude = {
  contact: {
    select: {
      id: true,
      name: true,
      email: true,
      phone: { select: { e164: true } },
      avatar_ref: true,
      tags: tagSelect,
    },
  },
  tags: tagSelect,
  assignee_user: include.assignee_user,
  assignee_agent: include.assignee_agent,
} as const;

type CardRow = Prisma.dealGetPayload<{ include: typeof cardInclude }>;

const assigneeOf = (
  row: Pick<DealRow, "assignee_user" | "assignee_agent">,
): AssigneeDTO | null =>
  row.assignee_agent
    ? { type: "agent", ...row.assignee_agent }
    : row.assignee_user
      ? userAssignee(row.assignee_user)
      : null;

const isAssignedTo = (row: DealRow, target: AssigneeTarget): boolean =>
  target === null
    ? row.assignee_user_id === null && row.assignee_agent_id === null
    : target.type === "user"
      ? row.assignee_user_id === target.userId
      : row.assignee_agent_id === target.agentId;

/** A BIGINT of cents: at most `MAX_DEAL_VALUE_CENTS` (CHECK), well inside a
 *  safe integer. */
const centsOf = (value: bigint | null): number | null =>
  value === null ? null : Number(value);

/** Absent stays as it is, null clears it. */
const centsField = (
  value: number | null | undefined,
): bigint | null | undefined =>
  value === undefined || value === null ? value : BigInt(value);

const isPrismaCode = (error: unknown, code: string): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

/** A search typed as a number ("+55 (48) 9910") is also looked for in the
 *  phones, by its digits. */

const byLabel = (a: { label: string }, b: { label: string }): number =>
  a.label.localeCompare(b.label);

const inOrderOf = <T extends { id: string }>(ids: string[], rows: T[]): T[] => {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => byId.get(id) ?? []);
};

/** The pipeline, locked FOR SHARE: a stage save (FOR UPDATE) waits for this
 *  write, and this write for it. False when it is not the account's. */
async function lockPipeline(
  tx: Prisma.TransactionClient,
  accountId: string,
  pipelineId: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<unknown[]>`
    SELECT 1 FROM pipeline
    WHERE id = ${pipelineId} AND account_id = ${accountId}
    FOR SHARE`;
  return rows.length > 0;
}

async function stagesOf(
  tx: Prisma.TransactionClient,
  accountId: string,
  pipelineId: string,
): Promise<PipelineStage[]> {
  const rows = await tx.pipeline_stage.findMany({
    where: { account_id: accountId, pipeline_id: pipelineId },
    orderBy: { position: "asc" },
  });
  return rows.map(pipelineStageToEntity);
}

/** A key before the stage's first deal. The stage row is locked FOR UPDATE
 *  first: two deals going to its top at once take turns, never one key. */
async function topOf(
  tx: Prisma.TransactionClient,
  accountId: string,
  stageId: string,
): Promise<string> {
  await lockStage(tx, accountId, stageId);
  const first = await tx.deal.findFirst({
    where: { account_id: accountId, stage_id: stageId },
    orderBy: { position: "asc" },
    select: { position: true },
  });
  return positionBetween(null, first?.position ?? null);
}

/** The stage row, locked FOR UPDATE: two deals placed in it take turns. */
async function lockStage(
  tx: Prisma.TransactionClient,
  accountId: string,
  stageId: string,
): Promise<void> {
  await tx.$queryRaw`
    SELECT 1 FROM pipeline_stage
    WHERE id = ${stageId} AND account_id = ${accountId}
    FOR UPDATE`;
}

/** The keys around the place a card was dropped, as the column is now (the
 *  card itself left out): after `beforeId`, else before `afterId`, else (an
 *  anchor gone from the stage) at the top. */
async function gapAt(
  tx: Prisma.TransactionClient,
  accountId: string,
  id: string,
  place: DealPlace,
): Promise<{ before: string | null; after: string | null }> {
  const inStage = {
    account_id: accountId,
    stage_id: place.stageId,
    NOT: { id },
  };
  const anchorOf = (anchorId: string | undefined) =>
    anchorId && anchorId !== id
      ? tx.deal.findFirst({
          where: { ...inStage, id: anchorId },
          select: { position: true },
        })
      : null;
  const firstAfter = async (position: string | null) =>
    (
      await tx.deal.findFirst({
        where:
          position === null
            ? inStage
            : { ...inStage, position: { gt: position } },
        orderBy: { position: "asc" },
        select: { position: true },
      })
    )?.position ?? null;

  const before = await anchorOf(place.beforeId);
  if (before)
    return {
      before: before.position,
      after: await firstAfter(before.position),
    };
  const after = await anchorOf(place.afterId);
  if (after) {
    const previous = await tx.deal.findFirst({
      where: { ...inStage, position: { lt: after.position } },
      orderBy: { position: "desc" },
      select: { position: true },
    });
    return { before: previous?.position ?? null, after: after.position };
  }
  return { before: null, after: await firstAfter(null) };
}

/**
 * Fresh, short keys for the whole stage, the moved deal at the gap: its key
 * comes back for it to be saved with. The stage's other deals are locked
 * (in key order, past the usual pipeline → deal → stage order: a rare cycle
 * with another renumber fails the move, and the board reads it again); one
 * that left meanwhile is not rewritten. The unique index on `(stage_id,
 * position)` is checked row by row, so every key first goes out of the way
 * (`~` sorts after every digit and is never a key); the moved deal keeps its
 * temporary key until the caller saves it.
 */
async function renumber(
  tx: Prisma.TransactionClient,
  accountId: string,
  id: string,
  stageId: string,
  gapBefore: string | null,
): Promise<string> {
  const column = await tx.$queryRaw<{ id: string; position: string }[]>`
    SELECT id, position FROM deal
    WHERE account_id = ${accountId} AND stage_id = ${stageId} AND id <> ${id}
    ORDER BY position, id
    FOR UPDATE`;
  const index =
    gapBefore === null
      ? 0
      : column.filter((row) => row.position <= gapBefore).length;
  const ids = column.map((row) => row.id);
  ids.splice(index, 0, id);
  const keys = positionsBetween(null, null, ids.length);
  await tx.$executeRaw`
    UPDATE deal SET position = '~' || id
    WHERE account_id = ${accountId} AND (stage_id = ${stageId} OR id = ${id})`;
  const others = ids.filter((dealId) => dealId !== id);
  const otherKeys = keys.filter((_, i) => i !== index);
  await tx.$executeRaw`
    UPDATE deal SET position = v.key
    FROM unnest(${others}::text[], ${otherKeys}::text[]) AS v(id, key)
    WHERE deal.id = v.id AND deal.account_id = ${accountId}
      AND deal.stage_id = ${stageId}`;
  return keys[index] as string;
}

const assigneeColumns = (target: AssigneeTarget) => ({
  assignee_user_id: target?.type === "user" ? target.userId : null,
  assignee_agent_id: target?.type === "agent" ? target.agentId : null,
});

@injectable()
export class PrismaDealsRepository implements IDealsRepository {
  private toEntity(
    row: Omit<DealRow, "tags"> & { tags: { tag_id: string }[] },
  ): Deal {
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
      valueCents: centsOf(row.value_cents),
      tagIds: row.tags.map((tag) => tag.tag_id),
      assignee: assigneeOf(row),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  private toCard(row: CardRow): DealCard {
    return {
      id: row.id,
      pipelineId: row.pipeline_id,
      stageId: row.stage_id,
      status: row.status,
      stageEnteredAt: row.stage_entered_at,
      lostReason: row.lost_reason,
      closedAt: row.closed_at,
      valueCents: centsOf(row.value_cents),
      createdAt: row.created_at,
      contact: {
        id: row.contact.id,
        name: row.contact.name,
        email: row.contact.email,
        phone: row.contact.phone?.e164 ?? null,
        // The CHECK keeps it in the range.
        avatarRef: row.contact.avatar_ref as AvatarRef,
      },
      contactTags: row.contact.tags.map(({ tag }) => tag).sort(byLabel),
      dealTags: row.tags.map(({ tag }) => tag).sort(byLabel),
      assignee: assigneeOf(row),
    };
  }

  async findById(accountId: string, id: string): Promise<Deal | null> {
    try {
      const row = await dealClient().deal.findFirst({
        where: { id, account_id: accountId },
        include,
      });
      return row ? this.toEntity(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findCard(accountId: string, id: string): Promise<DealCard | null> {
    try {
      const row = await dealClient().deal.findFirst({
        where: { id, account_id: accountId },
        include: cardInclude,
      });
      return row ? this.toCard(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listByStage(accountId: string, stageId: string): Promise<Deal[]> {
    try {
      const rows = await dealClient().deal.findMany({
        where: { account_id: accountId, stage_id: stageId },
        // The column is `COLLATE "C"`: the order of `deal-position`.
        orderBy: [{ position: "asc" }, { id: "asc" }],
        include,
      });
      return rows.map((row) => this.toEntity(row));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listByContact(
    accountId: string,
    contactId: string,
    limit: number,
    before?: { at: Date; id: string },
  ): Promise<ContactDealDTO[]> {
    try {
      const rows = await dealClient().deal.findMany({
        where: {
          account_id: accountId,
          contact_id: contactId,
          ...(before && {
            OR: [
              { created_at: { lt: before.at } },
              { created_at: before.at, id: { lt: before.id } },
            ],
          }),
        },
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        take: limit,
        select: {
          id: true,
          pipeline_id: true,
          stage_id: true,
          status: true,
          value_cents: true,
          stage_entered_at: true,
          created_at: true,
          pipeline: {
            select: { name: true, group: { select: { name: true } } },
          },
          stage: { select: { name: true, color: true } },
          assignee_user: include.assignee_user,
          assignee_agent: include.assignee_agent,
        },
      });
      return rows.map((row) => ({
        id: row.id,
        groupName: row.pipeline.group.name,
        pipelineId: row.pipeline_id,
        pipelineName: row.pipeline.name,
        stageId: row.stage_id,
        stageName: row.stage.name,
        stageColor: row.stage.color,
        status: row.status,
        valueCents: row.value_cents === null ? null : Number(row.value_cents),
        stageEnteredAt: row.stage_entered_at.toISOString(),
        createdAt: row.created_at.toISOString(),
        assignee: assigneeOf(row),
      }));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listColumn(
    accountId: string,
    query: DealColumnQuery,
  ): Promise<DealColumnPage> {
    const { pipelineId, stageId, filter, sort, after, limit } = query;
    const where = filterSql(accountId, pipelineId, filter);
    const byPosition = sortsByPosition(sort);
    const descending = sort === "shortestInStage";
    const stage = stageId
      ? Prisma.sql`AND d.stage_id = ${stageId}`
      : Prisma.empty;
    // The indexes `(stage_id, position)` and `(stage_id, stage_entered_at)`.
    const order = byPosition
      ? Prisma.sql`d.position, d.id`
      : descending
        ? Prisma.sql`d.stage_entered_at DESC, d.id DESC`
        : Prisma.sql`d.stage_entered_at, d.id`;
    const page =
      after?.by === "position" && byPosition
        ? Prisma.sql`AND (d.position, d.id) > (${after.position}, ${after.id})`
        : after?.by === "time" && !byPosition
          ? descending
            ? Prisma.sql`AND (d.stage_entered_at, d.id) < (${after.at}, ${after.id})`
            : Prisma.sql`AND (d.stage_entered_at, d.id) > (${after.at}, ${after.id})`
          : Prisma.empty;
    try {
      // One more row tells whether there is another page.
      const rows = await bounded(
        (tx) => tx.$queryRaw<
          { id: string; position: string; stage_entered_at: Date }[]
        >`
          SELECT d.id, d.position, d.stage_entered_at FROM deal d
          WHERE ${where} ${stage} ${page}
          ORDER BY ${order}
          LIMIT ${limit + 1}`,
      );
      const kept = rows.slice(0, limit);
      const ids = kept.map(({ id }) => id);
      const cards =
        ids.length === 0
          ? []
          : await dealClient().deal.findMany({
              where: { account_id: accountId, id: { in: ids } },
              include: cardInclude,
            });
      const last = kept.at(-1);
      return {
        cards: inOrderOf(ids, cards).map((row) => this.toCard(row)),
        next:
          rows.length > limit && last
            ? byPosition
              ? { by: "position", position: last.position, id: last.id }
              : { by: "time", at: last.stage_entered_at, id: last.id }
            : null,
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  readonly board = board;
  async create(accountId: string, data: CreateDealData): Promise<Deal | null> {
    try {
      const row = await writeDeal(async (tx) => {
        if (!(await lockPipeline(tx, accountId, data.pipelineId))) return null;
        const stages = await stagesOf(tx, accountId, data.pipelineId);
        const stage = stages.find(({ id }) => id === data.stageId);
        if (!stage) throw pipelineStageNotFound();
        if (stage.isExit) throw dealStatusStageMismatch();
        // The foreign key ignores `deleted_at` and its lock lets the contact
        // be deleted meanwhile, after the trigger `contact_deals` ran: FOR
        // SHARE makes that delete (or merge) wait and take this deal too.
        const live = await tx.$queryRaw<unknown[]>`
          SELECT 1 FROM contact
          WHERE id = ${data.contactId} AND account_id = ${accountId}
            AND deleted_at IS NULL
          FOR SHARE`;
        if (live.length === 0) throw dealContactNotFound();
        const close = data.close;
        const target = close ? Deal.exitOf(stages) : stage;
        const assignee = data.assignee ?? null;
        const isAvailable =
          assignee && (await lockAssignee(tx, accountId, assignee));
        const deal = await tx.deal.create({
          data: {
            account_id: accountId,
            pipeline_id: data.pipelineId,
            stage_id: target.id,
            contact_id: data.contactId,
            position: await topOf(tx, accountId, target.id),
            value_cents: centsField(data.valueCents) ?? null,
            ...(isAvailable && assigneeColumns(assignee)),
            ...(close && {
              status: close.status,
              reopen_stage_id: stage.id,
              lost_reason: lostReasonFor(close.status, close.lostReason),
              closed_at: new Date(),
            }),
            // `account_id` of each row comes from the deal's composite key.
            tags: { create: data.tagIds.map((tagId) => ({ tag_id: tagId })) },
          },
          include,
        });
        if (data.customFields)
          await replaceCustomFields(
            tx,
            { kind: "deal", accountId, id: deal.id },
            data.customFields,
          );
        return deal;
      });
      return row ? this.toEntity(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async importMany(
    accountId: string,
    pipelineId: string,
    stageId: string,
    contactIds: string[],
  ): Promise<ImportedDeal[] | null> {
    try {
      return await writeDeal(async (tx) => {
        if (!(await lockPipeline(tx, accountId, pipelineId))) return null;
        const stage = (await stagesOf(tx, accountId, pipelineId)).find(
          ({ id }) => id === stageId,
        );
        if (!stage) throw pipelineStageNotFound();
        if (stage.isExit) throw dealStatusStageMismatch();
        if (contactIds.length === 0) return [];
        // FOR SHARE, as in `create`, in id order: two imports of the same
        // contacts never wait on each other in a circle.
        const live = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM contact
          WHERE id = ANY(${contactIds}::text[]) AND account_id = ${accountId}
            AND deleted_at IS NULL
          ORDER BY id
          FOR SHARE`;
        const found = new Set(live.map(({ id }) => id));
        const picked = contactIds.filter((id) => found.has(id));
        if (picked.length === 0) return [];
        await lockStage(tx, accountId, stageId);
        const first = await tx.deal.findFirst({
          where: { account_id: accountId, stage_id: stageId },
          orderBy: { position: "asc" },
          select: { position: true },
        });
        const keys = positionsBetween(
          null,
          first?.position ?? null,
          picked.length,
        );
        const made = await tx.deal.createManyAndReturn({
          data: picked.map((contactId, i) => ({
            account_id: accountId,
            pipeline_id: pipelineId,
            stage_id: stageId,
            contact_id: contactId,
            position: keys[i] as string,
          })),
          select: { id: true, contact_id: true, position: true },
        });
        // The order given is the order of the keys.
        return made
          .sort((a, b) => (a.position < b.position ? -1 : 1))
          .map((row) => ({ id: row.id, contactId: row.contact_id }));
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async changeStatus(
    accountId: string,
    id: string,
    change: { status: Deal["status"]; lostReason: string | null },
    now: Date,
  ): Promise<DealChange | null> {
    try {
      return await writeDeal(async (tx) => {
        const found = await tx.deal.findFirst({
          where: { id, account_id: accountId },
          select: { pipeline_id: true },
        });
        // The pipeline first, then the deal, then the stage: the order of a
        // stage save, so the two never wait on each other in a circle.
        if (!found || !(await lockPipeline(tx, accountId, found.pipeline_id))) {
          return null;
        }
        const locked = await tx.$queryRaw<unknown[]>`
          SELECT 1 FROM deal WHERE id = ${id} AND account_id = ${accountId}
          FOR UPDATE`;
        if (locked.length === 0) return null;
        const current = await tx.deal.findFirstOrThrow({
          where: { id, account_id: accountId },
          include,
        });
        const deal = this.toEntity(current);
        const stages = await stagesOf(tx, accountId, deal.pipelineId);
        const target = deal.statusTarget(change.status, stages);
        const position = target
          ? await topOf(tx, accountId, target.id)
          : deal.position;
        const { state } = deal.withStatus(
          change.status,
          change.lostReason,
          stages,
          position,
          now,
        );
        const row = await tx.deal.update({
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
        return { before: deal, after: this.toEntity(row) };
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async move(
    accountId: string,
    id: string,
    place: DealPlace,
    now: Date,
  ): Promise<DealChange | null> {
    try {
      return await writeDeal(async (tx) => {
        const found = await tx.deal.findFirst({
          where: { id, account_id: accountId },
          select: { pipeline_id: true },
        });
        // The order of every deal write: pipeline, deal, stage.
        if (!found || !(await lockPipeline(tx, accountId, found.pipeline_id))) {
          return null;
        }
        const locked = await tx.$queryRaw<unknown[]>`
          SELECT 1 FROM deal WHERE id = ${id} AND account_id = ${accountId}
          FOR UPDATE`;
        if (locked.length === 0) return null;
        const current = await tx.deal.findFirstOrThrow({
          where: { id, account_id: accountId },
          include,
        });
        const deal = this.toEntity(current);
        const stages = await stagesOf(tx, accountId, deal.pipelineId);
        const target = stages.find((stage) => stage.id === place.stageId);
        if (!target) throw pipelineStageNotFound();
        // Refused before anything is locked or renumbered.
        deal.moveTo(target, deal.position, now);
        await lockStage(tx, accountId, target.id);
        const gap = await gapAt(tx, accountId, id, place);
        let position = positionBetween(gap.before, gap.after);
        if (isPositionTooLong(position)) {
          position = await renumber(tx, accountId, id, target.id, gap.before);
        }
        const { state } = deal.moveTo(target, position, now);
        const row = await tx.deal.update({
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
        return { before: deal, after: this.toEntity(row) };
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async update(
    accountId: string,
    id: string,
    data: UpdateDealData,
  ): Promise<{ deal: Deal; valueBefore: number | null } | null> {
    try {
      return await writeDeal(async (tx) => {
        const [before] = await tx.$queryRaw<{ value_cents: bigint | null }[]>`
          SELECT value_cents FROM deal
          WHERE id = ${id} AND account_id = ${accountId}
          FOR UPDATE`;
        if (!before) return null;
        const row = await tx.deal.update({
          where: { id_account_id: { id, account_id: accountId } },
          data: { value_cents: centsField(data.valueCents) },
          include,
        });
        return {
          deal: this.toEntity(row),
          valueBefore: centsOf(before.value_cents),
        };
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  changeTag(
    accountId: string,
    id: string,
    tagId: string,
    action: "tag" | "untag",
  ): Promise<DealTagsChange | null> {
    return this.writeTags(accountId, id, (current) => {
      if (action === "untag") return current.filter((tag) => tag !== tagId);
      if (current.includes(tagId)) return current;
      if (current.length >= MAX_DEAL_TAGS)
        throw new ConflictError("Too many deal tags");
      return [...current, tagId];
    });
  }

  setTags(
    accountId: string,
    id: string,
    tagIds: string[],
  ): Promise<DealTagsChange | null> {
    return this.writeTags(accountId, id, () => tagIds);
  }

  /** The tags `next` gives for the ones the deal has, which is locked. */
  private async writeTags(
    accountId: string,
    id: string,
    next: (current: string[]) => string[],
  ): Promise<DealTagsChange | null> {
    try {
      return await writeDeal(async (tx) => {
        const locked = await tx.$queryRaw<unknown[]>`
          SELECT 1 FROM deal WHERE id = ${id} AND account_id = ${accountId}
          FOR UPDATE`;
        if (!locked.length) return null;
        const where = { id_account_id: { id, account_id: accountId } };
        const before = (
          await tx.deal_tag.findMany({
            where: { deal_id: id, account_id: accountId },
            ...tagSelect,
          })
        ).map(({ tag }) => tag);
        const tagIds = next(before.map((tag) => tag.id));
        const removed = before.filter((tag) => !tagIds.includes(tag.id));
        const addedIds = tagIds.filter(
          (tagId) => !before.some((tag) => tag.id === tagId),
        );
        const row = await tx.deal.update({
          where,
          data: {
            ...((removed.length > 0 || addedIds.length > 0) && {
              tags: {
                deleteMany: { tag_id: { in: removed.map((tag) => tag.id) } },
                create: addedIds.map((tagId) => ({ tag_id: tagId })),
              },
            }),
          },
          include: { ...include, tags: { include: tagSelect.select } },
        });
        const added = row.tags
          .map(({ tag }) => tag)
          .filter((tag) => addedIds.includes(tag.id));
        return { deal: this.toEntity(row), added, removed };
      });
    } catch (error) {
      if (error instanceof ConflictError) throw error;
      throw mapPrismaError(error);
    }
  }

  async delete(accountId: string, id: string): Promise<boolean> {
    try {
      const { count } = await dealClient().deal.deleteMany({
        where: { id, account_id: accountId },
      });
      return count > 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async assign(
    accountId: string,
    id: string,
    target: AssigneeTarget,
  ): Promise<DealAssignment | null> {
    try {
      return await writeDeal(async (tx) => {
        const locked = await tx.$queryRaw<unknown[]>`
          SELECT 1 FROM deal WHERE id = ${id} AND account_id = ${accountId}
          FOR UPDATE`;
        if (locked.length === 0) return null;
        const current = await tx.deal.findFirstOrThrow({
          where: { id, account_id: accountId },
          include,
        });
        const from = assigneeOf(current);
        if (isAssignedTo(current, target)) {
          return { deal: this.toEntity(current), from, changed: false };
        }
        if (target?.type === "user") {
          // The foreign key knows neither the account nor `deleted_at`.
          if (!(await lockMember(tx, accountId, target.userId)))
            throw assigneeUserNotFound();
        }
        const row = await tx.deal.update({
          where: { id_account_id: { id, account_id: accountId } },
          data: assigneeColumns(target),
          include,
        });
        return { deal: this.toEntity(row), from, changed: true };
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async claimFree(
    accountId: string,
    id: string,
    target: NonNullable<AssigneeTarget>,
  ): Promise<{ deal: Deal; claimed: boolean } | null> {
    try {
      return await writeDeal(async (tx) => {
        const isAvailable = await lockAssignee(tx, accountId, target);
        // One conditional UPDATE: of two asking at once, one wins.
        const { count } = isAvailable
          ? await tx.deal.updateMany({
              where: {
                id,
                account_id: accountId,
                assignee_user_id: null,
                assignee_agent_id: null,
              },
              data: assigneeColumns(target),
            })
          : { count: 0 };
        const row = await tx.deal.findFirst({
          where: { id, account_id: accountId },
          include,
        });
        return row ? { deal: this.toEntity(row), claimed: count > 0 } : null;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async markStalledInternal(now: Date, limit: number): Promise<StalledDeal[]> {
    try {
      const marked = await dealClient().$queryRaw<
        { id: string; stage_name: string; stalled_days: number }[]
      >`
        WITH late AS (
          SELECT d.id, s.name AS stage_name, p.stalled_days
          FROM pipeline p
          JOIN deal d ON d.pipeline_id = p.id AND d.status = 'OPEN'
          JOIN pipeline_stage s ON s.id = d.stage_id
          WHERE p.stalled_days IS NOT NULL
            AND d.stage_entered_at
              <= ${now}::timestamp - make_interval(days => p.stalled_days)
            AND d.stalled_entered_at IS DISTINCT FROM d.stage_entered_at
            AND EXISTS (SELECT 1 FROM account_feature f
              WHERE f.account_id = p.account_id AND f.key = 'PIPELINE')
          ORDER BY p.account_id, p.id, d.stage_entered_at, d.id
          LIMIT ${limit}
          FOR NO KEY UPDATE OF d SKIP LOCKED)
        UPDATE deal d SET stalled_entered_at = d.stage_entered_at
        FROM late WHERE d.id = late.id
        RETURNING d.id, late.stage_name, late.stalled_days`;
      if (marked.length === 0) return [];
      const known = new Map(marked.map((row) => [row.id, row]));
      const rows = await dealClient().deal.findMany({
        where: { id: { in: marked.map(({ id }) => id) } },
        orderBy: [
          { account_id: "asc" },
          { pipeline_id: "asc" },
          { stage_entered_at: "asc" },
          { id: "asc" },
        ],
        include,
      });
      return rows.map((row) => ({
        accountId: row.account_id,
        deal: this.toEntity(row),
        stageId: row.stage_id,
        stageName: known.get(row.id)?.stage_name ?? "",
        stageEnteredAt: row.stage_entered_at,
        stalledDays: known.get(row.id)?.stalled_days ?? 0,
      }));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async releaseAgentDeals(
    accountId: string,
    agentId: string,
    origin: ChangeOrigin,
  ): Promise<number> {
    try {
      return await writeDeal((tx) =>
        releaseDeals(tx, accountId, { type: "agent", agentId }, origin),
      );
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async countDealsByAgent(accountId: string): Promise<Map<string, number>> {
    try {
      // The index `(account_id, assignee_agent_id)`.
      const rows = await dealClient().deal.groupBy({
        by: ["assignee_agent_id"],
        where: { account_id: accountId, assignee_agent_id: { not: null } },
        _count: { _all: true },
      });
      return new Map(
        rows.flatMap((row) =>
          row.assignee_agent_id
            ? [[row.assignee_agent_id, row._count._all] as const]
            : [],
        ),
      );
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async report(
    accountId: string,
    { from, to }: { from: Date; to: Date },
  ): Promise<DealsReport> {
    try {
      const [open, closed, created] = await bounded((tx) =>
        Promise.all([
          tx.$queryRaw<
            {
              pipeline_id: string;
              stage_id: string;
              deals: number;
              value_cents: bigint;
            }[]
          >`
            SELECT pipeline_id, stage_id, count(*)::int AS deals,
                   COALESCE(sum(value_cents), 0)::bigint AS value_cents
            FROM deal
            WHERE account_id = ${accountId} AND status = 'OPEN'
            GROUP BY pipeline_id, stage_id`,
          tx.$queryRaw<
            {
              pipeline_id: string;
              status: "WON" | "LOST";
              lost_reason: string | null;
              deals: number;
              value_cents: bigint;
            }[]
          >`
            SELECT pipeline_id, status, lost_reason, count(*)::int AS deals,
                   COALESCE(sum(value_cents), 0)::bigint AS value_cents
            FROM deal
            WHERE account_id = ${accountId} AND status IN ('WON', 'LOST')
              AND closed_at >= ${from}::timestamp
              AND closed_at < ${to}::timestamp
            GROUP BY pipeline_id, status, lost_reason`,
          tx.$queryRaw<{ pipeline_id: string; deals: number }[]>`
            SELECT pipeline_id, count(*)::int AS deals
            FROM deal
            WHERE account_id = ${accountId}
              AND created_at >= ${from}::timestamp
              AND created_at < ${to}::timestamp
            GROUP BY pipeline_id`,
        ]),
      );
      return {
        open: open.map((row) => ({
          pipelineId: row.pipeline_id,
          stageId: row.stage_id,
          deals: row.deals,
          valueCents: Number(row.value_cents),
        })),
        closed: closed.map((row) => ({
          pipelineId: row.pipeline_id,
          status: row.status,
          lostReason: row.lost_reason,
          deals: row.deals,
          valueCents: Number(row.value_cents),
        })),
        created: created.map((row) => ({
          pipelineId: row.pipeline_id,
          deals: row.deals,
        })),
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
