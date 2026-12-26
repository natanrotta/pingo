import { injectable } from "tsyringe";
import type {
  AccountEventSource,
  AccountEventType,
  WebhookAssigneeDTO,
} from "@pingo/shared-types";
import { deleteInBatches } from "@core/database/delete-in-batches";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { Prisma } from "@generated/prisma/client";
import type {
  EventFeedFilter,
  IAccountEventFeedRepository,
} from "@modules/activity/domain/repository/account-event-feed-repository.interface";
import type { AccountEventRecord } from "@modules/activity/domain/value-object/event-message";
import {
  contactPerson,
  ofChannels,
  oncePerStart,
} from "./account-event-conditions";

interface FeedRow {
  duplicate_start: boolean;
  id: string;
  seq: number | null;
  type: string;
  contact_id: string | null;
  deal_id: string | null;
  pipeline_id: string | null;
  chat_id: string | null;
  campaign_id: string | null;
  ai_action_id: string | null;
  batch_id: string | null;
  source: string;
  payload: unknown;
  occurred_at: Date;
  actor_user_id: string | null;
  actor_agent_id: string | null;
  actor_key: string | null;
  actor_name: string | null;
  assignee_user_id: string | null;
  assignee_agent_id: string | null;
  assignee_key: string | null;
  assignee_name: string | null;
}

const who = (
  userId: string | null,
  agentId: string | null,
  key: string | null,
  name: string | null,
): WebhookAssigneeDTO =>
  agentId
    ? { type: "agent", id: agentId, key: key ?? "", name: name ?? "" }
    : userId
      ? { type: "user", id: userId }
      : null;

const toRecord = (row: FeedRow): AccountEventRecord => ({
  id: row.id,
  ...(row.duplicate_start && { duplicateStart: true }),
  seq: row.seq,
  type: row.type as AccountEventType,
  actor: who(
    row.actor_user_id,
    row.actor_agent_id,
    row.actor_key,
    row.actor_name,
  ),
  // `account_event_source_chk` keeps it in the list.
  source: row.source as AccountEventSource,
  subject: {
    contactId: row.contact_id,
    dealId: row.deal_id,
    pipelineId: row.pipeline_id,
    chatId: row.chat_id,
    campaignId: row.campaign_id,
    assignee: who(
      row.assignee_user_id,
      row.assignee_agent_id,
      row.assignee_key,
      row.assignee_name,
    ),
    aiActionId: row.ai_action_id,
    batchId: row.batch_id,
  },
  payload: row.payload as AccountEventRecord["payload"],
  occurredAt: row.occurred_at,
});

@injectable()
export class PrismaAccountEventFeedRepository implements IAccountEventFeedRepository {
  /** A deleted agent keeps its row, so its key and name still show. */
  private async read(
    accountId: string,
    where: Prisma.Sql,
    order: Prisma.Sql,
    limit: number,
  ): Promise<AccountEventRecord[]> {
    try {
      const rows = await prisma.$queryRaw<FeedRow[]>`
        SELECT CASE WHEN e.seq IS NULL AND e.type='chat.started'
                 THEN NOT (${oncePerStart}) ELSE false END AS duplicate_start,
               e.id, e.seq, e.type, e.contact_id, e.deal_id, e.pipeline_id,
               e.chat_id, e.campaign_id, e.ai_action_id, e.batch_id, e.source,
               e.payload, e.occurred_at, e.actor_user_id, e.actor_agent_id,
               a.key AS actor_key, a.name AS actor_name,
               e.assignee_user_id, e.assignee_agent_id,
               b.key AS assignee_key, b.name AS assignee_name
        FROM account_event e
        LEFT JOIN agent a
          ON a.id = e.actor_agent_id AND a.account_id = e.account_id
        LEFT JOIN agent b
          ON b.id = e.assignee_agent_id AND b.account_id = e.account_id
        WHERE e.account_id = ${accountId} AND ${where}
        ORDER BY ${order}
        LIMIT ${limit}`;
      return rows.map(toRecord);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async list(
    accountId: string,
    {
      after,
      types,
      channels,
      contactId,
      dealId,
      batchId,
      limit,
    }: EventFeedFilter,
  ): Promise<(AccountEventRecord & { seq: number })[]> {
    const conditions = [
      Prisma.sql`e.disposition IS DISTINCT FROM 'quarantined'`,
      after === undefined
        ? Prisma.sql`e.seq IS NOT NULL`
        : Prisma.sql`e.seq > ${after}`,
      Prisma.sql`e.type = ANY(${[...types]}::text[])`,
      ofChannels(channels),
      ...(contactId
        ? [Prisma.sql`e.contact_id IN ${contactPerson(accountId, contactId)}`]
        : []),
      dealId ? Prisma.sql`e.deal_id = ${dealId}` : oncePerStart,
      ...(batchId ? [Prisma.sql`e.batch_id = ${batchId}`] : []),
    ];
    const records = await this.read(
      accountId,
      Prisma.join(conditions, " AND "),
      after === undefined ? Prisma.sql`e.seq DESC` : Prisma.sql`e.seq`,
      limit,
    );
    // Only the numbered ones were asked for.
    const numbered = records as (AccountEventRecord & { seq: number })[];
    return after === undefined ? numbered.reverse() : numbered;
  }

  async findByIds(
    accountId: string,
    ids: string[],
  ): Promise<(AccountEventRecord & { seq: number })[]> {
    if (ids.length === 0) return [];
    const records = await this.read(
      accountId,
      Prisma.sql`e.id = ANY(${ids}::text[]) AND e.seq IS NOT NULL AND e.disposition IS DISTINCT FROM 'quarantined'`,
      Prisma.sql`e.seq`,
      ids.length,
    );
    return records as (AccountEventRecord & { seq: number })[];
  }

  async lastSeq(accountId: string): Promise<number> {
    try {
      const row = await prisma.account_event_stream.findUnique({
        where: { account_id: accountId },
        select: { last_seq: true },
      });
      return row?.last_seq ?? 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  listUnnumbered(
    accountId: string,
    limit: number,
  ): Promise<AccountEventRecord[]> {
    return this.read(
      accountId,
      Prisma.sql`e.seq IS NULL`,
      Prisma.sql`e.ordinal`,
      limit,
    );
  }

  async purgeMessages(before: Date): Promise<number> {
    // Each as written in its own index (`account_event_message_idx` and
    // `account_event_email_idx`), or it is not used.
    const purge = (type: Prisma.Sql) =>
      deleteInBatches(async (limit) => ({
        count: await prisma.$executeRaw`
          DELETE FROM account_event WHERE id IN (
            SELECT id FROM account_event
            WHERE ${type} AND created_at < ${before}
            ORDER BY created_at
            LIMIT ${limit} FOR UPDATE SKIP LOCKED)`,
      }));
    try {
      return (
        (await purge(Prisma.sql`type LIKE 'chat.message%'`)) +
        (await purge(Prisma.sql`type LIKE 'email.%'`))
      );
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
