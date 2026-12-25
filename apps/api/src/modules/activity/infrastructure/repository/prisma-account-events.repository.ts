import { injectable } from "tsyringe";
import {
  type AccountEventSource,
  type AccountEventType,
  type AssigneeDTO,
  type UserAvatarRef,
} from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { Prisma } from "@generated/prisma/client";
import {
  AccountEvent,
  type AccountEventProps,
} from "@modules/activity/domain/entity/account-event.entity";
import type {
  ContactEventsFilter,
  IAccountEventsRepository,
  StageMoveCount,
} from "@modules/activity/domain/repository/account-events-repository.interface";
import type { Actor } from "@modules/activity/domain/value-object/actor";

interface AccountEventRow {
  id: string;
  account_id: string;
  type: string;
  deal_id: string | null;
  contact_id: string | null;
  actor_user_id: string | null;
  actor_agent_id: string | null;
  source: string;
  ai_action_id: string | null;
  payload: unknown;
  occurred_at: Date;
  pipeline_name: string | null;
  user_name: string | null;
  user_avatar_ref: string | null;
  agent_name: string | null;
  agent_color: number | null;
}

const actorOf = (row: AccountEventRow): Actor =>
  row.actor_agent_id
    ? { type: "agent", agentId: row.actor_agent_id }
    : row.actor_user_id
      ? { type: "user", userId: row.actor_user_id }
      : null;

const authorOf = (row: AccountEventRow): AssigneeDTO | null => {
  if (row.actor_agent_id && row.agent_name !== null) {
    return {
      type: "agent",
      id: row.actor_agent_id,
      name: row.agent_name,
      color: row.agent_color ?? 0,
    };
  }
  if (row.actor_user_id && row.user_name !== null) {
    return {
      type: "user",
      id: row.actor_user_id,
      name: row.user_name,
      // The user's illustration of now; `user_avatar_ref_chk` keeps it in the list.
      ...(row.user_avatar_ref !== null && {
        avatarRef: row.user_avatar_ref as UserAvatarRef,
      }),
    };
  }
  return null;
};

@injectable()
export class PrismaAccountEventsRepository implements IAccountEventsRepository {
  private toEntity(row: AccountEventRow): AccountEvent {
    return new AccountEvent({
      id: row.id,
      accountId: row.account_id,
      type: row.type as AccountEventType,
      dealId: row.deal_id,
      contactId: row.contact_id,
      origin: {
        actor: actorOf(row),
        // `account_event_source_chk` keeps it in the list.
        source: row.source as AccountEventSource,
        ...(row.ai_action_id && { aiActionId: row.ai_action_id }),
      },
      payload: row.payload as AccountEventProps["payload"],
      occurredAt: row.occurred_at,
      author: authorOf(row),
      pipelineName: row.pipeline_name,
    });
  }

  /** Newest first, through an index `(account_id, <subject>, occurred_at DESC,
   *  id)`. A deleted agent keeps its row, so its name still shows. */
  private async list(
    accountId: string,
    where: Prisma.Sql,
    limit: number,
  ): Promise<AccountEvent[]> {
    try {
      const rows = await prisma.$queryRaw<AccountEventRow[]>`
        SELECT e.id, e.account_id, e.type, e.deal_id, e.contact_id,
               e.actor_user_id, e.actor_agent_id, e.source, e.ai_action_id,
               e.payload, e.occurred_at, p.name AS pipeline_name,
               u.name AS user_name, u.avatar_ref AS user_avatar_ref,
               a.name AS agent_name, a.color AS agent_color
        FROM account_event e
        LEFT JOIN pipeline p
          ON p.id = e.pipeline_id AND p.account_id = e.account_id
        LEFT JOIN "user" u
          ON u.id = e.actor_user_id AND EXISTS (SELECT 1 FROM account_membership m WHERE m.user_id=u.id AND m.account_id=e.account_id)
        LEFT JOIN agent a
          ON a.id = e.actor_agent_id AND a.account_id = e.account_id
        WHERE e.account_id = ${accountId} AND ${where}
        ORDER BY e.occurred_at DESC, e.id
        LIMIT ${limit}`;
      return rows.map((row) => this.toEntity(row));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  listByDeal(
    accountId: string,
    dealId: string,
    limit: number,
  ): Promise<AccountEvent[]> {
    return this.list(accountId, Prisma.sql`e.deal_id = ${dealId}`, limit);
  }

  listByContact(
    accountId: string,
    contactId: string,
    { types, channels, limit }: ContactEventsFilter,
  ): Promise<AccountEvent[]> {
    return this.list(
      accountId,
      Prisma.sql`e.contact_id IN (
          WITH RECURSIVE person AS (
            SELECT id FROM contact
            WHERE id = ${contactId} AND account_id = ${accountId}
            UNION
            SELECT c.id FROM contact c
            JOIN person ON c.merged_into_id = person.id
            WHERE c.account_id = ${accountId})
          SELECT id FROM person)
        AND e.type = ANY(${[...types]}::text[])
        AND (e.type NOT IN ('chat.started', 'chat.assigned')
          OR e.payload->>'channel' = ANY(${[...channels]}::text[]))
        AND NOT (e.type = 'chat.started' AND EXISTS (
          SELECT 1 FROM account_event o
          WHERE o.account_id = e.account_id AND o.contact_id = e.contact_id
            AND o.type = e.type AND o.batch_id = e.batch_id AND o.id < e.id))`,
      limit,
    );
  }

  async countStageMoves(
    accountId: string,
    { from, to }: { from: Date; to: Date },
    limit: number,
  ): Promise<StageMoveCount[]> {
    try {
      // The partial index `account_event_stage_moved_idx` (account, date, only
      // the stage moves).
      return await prisma.$queryRaw<StageMoveCount[]>`
        SELECT payload->>'fromStageId' AS "fromStageId",
               (array_agg(payload->>'fromStageName' ORDER BY occurred_at DESC))[1]
                 AS "fromStageName",
               payload->>'toStageId' AS "toStageId",
               (array_agg(payload->>'toStageName' ORDER BY occurred_at DESC))[1]
                 AS "toStageName",
               count(DISTINCT deal_id)::int AS deals
        FROM account_event
        WHERE account_id = ${accountId}
          AND type = 'deal.stage_moved'
          AND occurred_at >= ${from}::timestamp
          AND occurred_at < ${to}::timestamp
          AND payload->>'fromStageId' IS NOT NULL
          AND payload->>'toStageId' IS NOT NULL
        GROUP BY 1, 3
        ORDER BY deals DESC, 1, 3
        LIMIT ${limit}`;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
