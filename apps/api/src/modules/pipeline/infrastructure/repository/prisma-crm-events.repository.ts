import { injectable } from "tsyringe";
import type {
  AssigneeDTO,
  UserAvatarRef,
  CrmEventSource,
  DealEventType,
} from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type { crm_event_type } from "@generated/prisma/client";
import type { Actor } from "@modules/ai-actions/domain/value-object/actor";
import {
  CrmEvent,
  crmEventPayload,
} from "@modules/pipeline/domain/entity/crm-event.entity";
import type {
  ICrmEventsRepository,
  StageMoveCount,
} from "@modules/pipeline/domain/repository/crm-events-repository.interface";

interface CrmEventRow {
  id: string;
  account_id: string;
  deal_id: string;
  contact_id: string;
  type: crm_event_type;
  actor_user_id: string | null;
  actor_agent_id: string | null;
  source: string;
  ai_action_id: string | null;
  payload: unknown;
  occurred_at: Date;
  user_name: string | null;
  user_avatar_ref: string | null;
  agent_name: string | null;
  agent_color: number | null;
}

const actorOf = (row: CrmEventRow): Actor =>
  row.actor_agent_id
    ? { type: "agent", agentId: row.actor_agent_id }
    : row.actor_user_id
      ? { type: "user", userId: row.actor_user_id }
      : null;

/** Null for Pingo or the contact, and for a user that is gone for good. */
const authorOf = (row: CrmEventRow): AssigneeDTO | null => {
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
export class PrismaCrmEventsRepository implements ICrmEventsRepository {
  private toEntity(row: CrmEventRow): CrmEvent {
    const type = row.type.toLowerCase() as DealEventType;
    return new CrmEvent({
      id: row.id,
      accountId: row.account_id,
      dealId: row.deal_id,
      contactId: row.contact_id,
      type,
      // `crm_event_source_chk` keeps it in the list.
      origin: { actor: actorOf(row), source: row.source as CrmEventSource },
      aiActionId: row.ai_action_id,
      payload: crmEventPayload(type, row.payload),
      occurredAt: row.occurred_at,
      author: authorOf(row),
    });
  }

  async insert(event: CrmEvent): Promise<void> {
    const { actor, source } = event.origin;
    try {
      await prisma.$executeRaw`
        INSERT INTO crm_event (id, account_id, deal_id, contact_id, type,
          actor_user_id, actor_agent_id, source, ai_action_id, payload,
          occurred_at)
        VALUES (${event.id}, ${event.accountId}, ${event.dealId},
          ${event.contactId}, ${event.type.toUpperCase()}::crm_event_type,
          ${actor?.type === "user" ? actor.userId : null},
          ${actor?.type === "agent" ? actor.agentId : null},
          ${source}, ${event.aiActionId},
          ${JSON.stringify(event.payload)}::jsonb, ${event.occurredAt})
        ON CONFLICT (id) DO NOTHING`;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listByDeal(
    accountId: string,
    dealId: string,
    limit: number,
  ): Promise<CrmEvent[]> {
    try {
      // The index `(account_id, deal_id, occurred_at DESC, id)`. A deleted
      // agent keeps its row, so its name still shows.
      const rows = await prisma.$queryRaw<CrmEventRow[]>`
        SELECT e.id, e.account_id, e.deal_id, e.contact_id, e.type,
               e.actor_user_id, e.actor_agent_id, e.source, e.ai_action_id,
               e.payload, e.occurred_at,
               u.name AS user_name, u.avatar_ref AS user_avatar_ref,
               a.name AS agent_name, a.color AS agent_color
        FROM crm_event e
        LEFT JOIN "user" u
          ON u.id = e.actor_user_id AND EXISTS (SELECT 1 FROM account_membership m WHERE m.user_id=u.id AND m.account_id=e.account_id)
        LEFT JOIN agent a
          ON a.id = e.actor_agent_id AND a.account_id = e.account_id
        WHERE e.account_id = ${accountId} AND e.deal_id = ${dealId}
        ORDER BY e.occurred_at DESC, e.id
        LIMIT ${limit}`;
      return rows.map((row) => this.toEntity(row));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async countStageMoves(
    accountId: string,
    { from, to }: { from: Date; to: Date },
    limit: number,
  ): Promise<StageMoveCount[]> {
    try {
      // The partial index `crm_event_stage_moved_idx` (account, date, only
      // the stage moves).
      return await prisma.$queryRaw<StageMoveCount[]>`
        SELECT payload->>'fromStageId' AS "fromStageId",
               (array_agg(payload->>'fromStageName' ORDER BY occurred_at DESC))[1]
                 AS "fromStageName",
               payload->>'toStageId' AS "toStageId",
               (array_agg(payload->>'toStageName' ORDER BY occurred_at DESC))[1]
                 AS "toStageName",
               count(DISTINCT deal_id)::int AS deals
        FROM crm_event
        WHERE account_id = ${accountId}
          AND type = 'STAGE_MOVED'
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
