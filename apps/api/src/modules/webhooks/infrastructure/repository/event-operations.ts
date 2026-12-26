import {
  normalizeSeatFeatures,
  ACCOUNT_EVENT_TYPES,
  DEVICE_TYPES,
} from "@pingo/shared-types";
import { EventReader } from "@modules/activity/domain/value-object/event-reader";
import type {
  EventOperationRow,
  EventOperations,
  EventOperationsFilter,
} from "@pingo/shared-types";
import {
  canDeliverToAccount,
  canDeliverToAgent,
  canDeliverWebhook,
} from "@core/database/account-features";
import { prisma } from "@core/database/prisma/prisma-client";
import { Prisma } from "@generated/prisma/client";

const PAGE = 30;

// Compute the entitlement predicates in the same snapshot as totals and rows.
function scope(keys: string[]) {
  const features = normalizeSeatFeatures(keys);
  const reader = new EventReader(features);
  const types = [...reader.types],
    channels = [...reader.channels];
  const all =
    types.length === ACCOUNT_EVENT_TYPES.length &&
    channels.length === DEVICE_TYPES.length;
  const agents = features.includes("AI_ACTIONS") && features.includes("MCP");
  const devices = Prisma.sql`type::text=ANY(${channels}::text[])`;
  const fact = all
    ? Prisma.sql`true`
    : Prisma.sql`(type=ANY(${types}::text[]) AND (payload->>'channel' IS NULL OR payload->>'channel'=ANY(${channels}::text[])))`;
  const work = Prisma.sql`(${agents} AND event_types <@ ${types}::text[] AND CASE subject_type
   WHEN 'chat' THEN EXISTS(SELECT FROM chat WHERE id=w.subject_id AND ${devices})
   WHEN 'device' THEN EXISTS(SELECT FROM device WHERE id=w.subject_id AND ${devices})
   ELSE true END)`;
  const input = Prisma.sql`(CASE source WHEN 'email' THEN ${features.includes("EMAIL_MARKETING")} WHEN 'instagram' THEN ${features.includes("INSTAGRAM")} WHEN 'whatsapp' THEN ${features.includes("WHATSAPP_OFFICIAL")} ELSE false END)`;
  const history = Prisma.sql`((destination NOT IN ('agent','pull') OR ${agents})
   AND scope_channels <@ ${channels}::text[] AND scope_types <@ ${types}::text[]
   AND (${all} OR scope_captured AND CASE WHEN destination IN ('device','device_event') THEN cardinality(scope_channels)>0
    WHEN destination IN ('account','account_event') THEN cardinality(scope_types)>0 ELSE true END))`;
  return { agents, devices, fact, work, input, history, channels, all };
}
type Scope = ReturnType<typeof scope>;
function pending(accountId: string, now: Date, access: Scope) {
  // Use the same gates and FIFO partitions as claimNext. A search must not
  // remove an earlier event before we identify the head of each line.
  return Prisma.sql`
  WITH lines AS (
    SELECT id,created_at AS at,event_type,coalesce(event_id,'evt_'||device_id||'_'||event_seq) AS event_id,
      account_webhook_id,agent_id,device_id,attempts,cycle,last_status_code,last_error,claim_id,next_attempt_at,
      first_value(id) OVER (PARTITION BY account_webhook_id,agent_id,device_id,hook ORDER BY event_seq,id) AS head,
      CASE WHEN device_id IS NOT NULL THEN ${canDeliverWebhook}
        WHEN agent_id IS NOT NULL THEN ${canDeliverToAgent}
        ELSE ${canDeliverToAccount} END AS enabled
    FROM webhook_delivery WHERE status='PENDING' AND (
      (account_webhook_id IN (SELECT id FROM account_webhook WHERE account_id=${accountId}) AND
        ${
          access.all
            ? Prisma.sql`true`
            : Prisma.sql`CASE event_type
          WHEN 'batch.completed' THEN (SELECT bool_and(${access.fact}) FROM account_event WHERE account_id=${accountId} AND batch_event_id=webhook_delivery.event_id)
          WHEN 'chat.started' THEN EXISTS(SELECT FROM account_event WHERE account_id=${accountId} AND type='chat.started' AND (batch_id=webhook_delivery.event_id OR id=webhook_delivery.event_id) AND ${access.fact})
          ELSE EXISTS(SELECT FROM account_event WHERE account_id=${accountId} AND id=webhook_delivery.event_id AND ${access.fact})
        END`
        })
      OR (${access.agents} AND agent_id IN (SELECT id FROM agent WHERE account_id=${accountId}) AND
       ${
         access.all
           ? Prisma.sql`true`
           : Prisma.sql`EXISTS(SELECT FROM agent_work w WHERE w.agent_id=webhook_delivery.agent_id AND w.account_id=${accountId} AND ${access.work}
          AND (w.id=webhook_delivery.event_id OR (w.subject_type='action' AND w.subject_id||':decided'=webhook_delivery.event_id)))`
       })
      OR device_id IN (SELECT id FROM device WHERE account_id=${accountId} AND ${access.devices}))
  )
  SELECT *, CASE
    WHEN claim_id IS NOT NULL AND next_attempt_at > ${now} THEN 'sending'
    WHEN head<>id THEN 'blocked'
    WHEN NOT enabled THEN 'suspended'
    WHEN claim_id IS NOT NULL THEN 'overdue'
    WHEN next_attempt_at <= ${now} THEN 'ready'
    WHEN attempts>0 THEN 'retry' ELSE 'scheduled' END AS state
  FROM lines`;
}

function timeline(
  accountId: string,
  filter: EventOperationsFilter,
  queue: Prisma.Sql,
  access: Scope,
) {
  switch (filter.view) {
    case "queue":
      return Prisma.sql`
   SELECT id,event_id,event_type,
     CASE WHEN device_id IS NOT NULL THEN 'device' WHEN agent_id IS NOT NULL THEN 'agent' ELSE 'account' END AS destination,
     coalesce(device_id,agent_id,account_webhook_id) AS destination_id,id AS delivery_id,
     nullif(head,id) AS blocked_by,state,cycle,attempts AS attempt,last_status_code AS http_code,
     last_error AS error,at,NULL::timestamp AS finished_at,next_attempt_at AS next_at,NULL::timestamp AS confirmed_at
   FROM (${queue}) q`;
    case "changes":
      return Prisma.sql`
   SELECT lpad(id::text,20,'0') AS id,coalesce(operator_id,'system') AS event_id,hook AS event_type,destination,destination_id,
   NULL::text AS delivery_id,NULL::text AS blocked_by,reason AS state,NULL::int AS cycle,NULL::int AS attempt,
   NULL::int AS http_code,NULL::text AS error,created_at AS at,NULL::timestamp AS finished_at,
   NULL::timestamp AS next_at,NULL::timestamp AS confirmed_at
   FROM destination_revision WHERE account_id=${accountId} AND CASE destination WHEN 'agent' THEN ${access.agents}
    WHEN 'device' THEN EXISTS(SELECT FROM device WHERE id=destination_id AND ${access.devices}) ELSE true END`;
    case "inbox":
      return Prisma.sql`
   SELECT id,id AS event_id,kind AS event_type,source AS destination,target_id AS destination_id,
   NULL::text AS delivery_id,NULL::text AS blocked_by,state,NULL::int AS cycle,attempts AS attempt,
   NULL::int AS http_code,NULL::text AS error,created_at AS at,finished_at,
   CASE WHEN finished_at IS NULL THEN due_at END AS next_at,NULL::timestamp AS confirmed_at
   FROM event_inbox WHERE account_id=${accountId} AND ${access.input}`;
    case "history":
      return Prisma.sql`
   SELECT id,event_id,NULL::text AS event_type,destination,destination_id,delivery_id,NULL::text AS blocked_by,
     outcome AS state,cycle,attempt,http_code,error,started_at AS at,finished_at,next_at,NULL::timestamp AS confirmed_at
   FROM delivery_attempt WHERE account_id=${accountId} AND ${access.history}`;
    case "works":
      return Prisma.sql`
   SELECT id,CASE WHEN subject_type='action' AND via='webhook' THEN subject_id||':decided' ELSE id END AS event_id,
     NULL::text AS event_type,coalesce(via,'agent') AS destination,agent_id AS destination_id,
     NULL::text AS delivery_id,NULL::text AS blocked_by,status AS state,cycle,attempts AS attempt,NULL::int AS http_code,error,
     created_at AS at,finished_at,CASE WHEN status='delivered' THEN expires_at WHEN status IN ('queued','gathering','held') THEN due_at END AS next_at,confirmed_at
   FROM agent_work w WHERE account_id=${accountId} AND ${access.work}
     ${
       filter.eventId
         ? Prisma.sql`AND (w.id=${filter.eventId} OR (subject_type='action' AND subject_id||':decided'=${filter.eventId})
      OR EXISTS (SELECT 1 FROM agent_work_event e WHERE e.work_id=w.id AND e.event_id=${filter.eventId}))`
         : Prisma.empty
     }`;
    case "events":
      return Prisma.sql`
   SELECT id,coalesce(batch_event_id,CASE WHEN type='chat.started' THEN coalesce(batch_id,id) ELSE id END) AS event_id,
     type AS event_type,'account_event' AS destination,account_id AS destination_id,NULL::text AS delivery_id,
     NULL::text AS blocked_by,coalesce(disposition,CASE WHEN seq IS NULL THEN 'unpublished' ELSE 'unknown' END) AS state,
     NULL::int AS cycle,NULL::int AS attempt,NULL::int AS http_code,NULL::text AS error,
     created_at AS at,published_at AS finished_at,NULL::timestamp AS next_at,NULL::timestamp AS confirmed_at
   FROM account_event WHERE account_id=${accountId} AND ${access.fact}
   UNION ALL
   SELECT 'evt_'||e.device_id||'_'||e.seq,'evt_'||e.device_id||'_'||e.seq,e.type,'device_event',e.device_id,
     NULL,NULL,coalesce(e.disposition,CASE WHEN e.seq>s.relayed_seq THEN 'unpublished' ELSE 'unknown' END),
     NULL,NULL,NULL,NULL,e.created_at,e.published_at,NULL,NULL
   FROM device_event e JOIN device d ON e.device_id=d.id
     LEFT JOIN device_event_stream s ON s.device_id=e.device_id WHERE d.account_id=${accountId} AND d.type::text=ANY(${access.channels}::text[])`;
  }
}

type Dates = "at" | "nextAt" | "finishedAt" | "confirmedAt";
type Row = Omit<EventOperationRow, Dates> & {
  at: Date;
  nextAt: Date | null;
  finishedAt: Date | null;
  confirmedAt: Date | null;
};

export async function readEventOperations(
  accountId: string,
  filter: EventOperationsFilter,
): Promise<EventOperations> {
  const now = new Date();
  const since = new Date(now.getTime() - 86400000);
  const [summary, rows] = await prisma.$transaction(
    async (tx) => {
      const access = scope(
        (
          await tx.account_feature.findMany({
            where: { account_id: accountId },
            select: { key: true },
          })
        ).map((r) => r.key),
      );
      const queue = pending(accountId, now, access);
      const source = timeline(accountId, filter, queue, access);
      const oldestFirst = filter.view === "queue";
      const direction = oldestFirst ? Prisma.sql`ASC` : Prisma.sql`DESC`;
      const cursor =
        filter.before && filter.beforeId
          ? Prisma.sql`AND (at,id) ${oldestFirst ? Prisma.sql`>` : Prisma.sql`<`} (${new Date(filter.before)},${filter.beforeId})`
          : Prisma.empty;
      const match =
        filter.eventId && filter.view !== "works"
          ? Prisma.sql`AND (event_id=${filter.eventId} OR id=${filter.eventId} OR delivery_id=${filter.eventId})`
          : Prisma.empty;
      return Promise.all([
        tx.$queryRaw<(EventOperations["counts"] & { oldest: Date | null })[]>`
   WITH q AS (${queue}), outcomes AS (
     SELECT count(*) FILTER(WHERE outcome='accepted')::int AS "accepted24h",
       count(*) FILTER(WHERE outcome IN ('failed','expired'))::int AS "failed24h",
       count(*) FILTER(WHERE outcome='interrupted')::int AS "interrupted24h"
     FROM delivery_attempt WHERE account_id=${accountId} AND ${access.history} AND finished_at>=${since}
   ), backlog AS (
     SELECT count(*)::int AS pending,min(at) AS oldest,
       count(*) FILTER(WHERE state='ready')::int AS ready,
       count(*) FILTER(WHERE state='sending')::int AS sending,
       count(*) FILTER(WHERE state='overdue')::int AS overdue,
       count(*) FILTER(WHERE state='scheduled')::int AS scheduled,
       count(*) FILTER(WHERE state='retry')::int AS retry,
       count(*) FILTER(WHERE state='blocked')::int AS blocked,
       count(*) FILTER(WHERE state='suspended')::int AS suspended FROM q
   )
   SELECT backlog.*,outcomes.*,
     (SELECT count(*)::int FROM event_inbox WHERE account_id=${accountId} AND ${access.input} AND finished_at IS NULL) AS "waitingInput",
     (SELECT count(*)::int FROM event_inbox WHERE account_id=${accountId} AND ${access.input} AND finished_at>=${since} AND state NOT IN ('applied','ignored')) AS "inboxFailures24h",
     (SELECT count(*)::int FROM account_event WHERE account_id=${accountId} AND ${access.fact} AND seq IS NULL) AS unpublished,
     (SELECT count(*)::int FROM account_event_batch b WHERE account_id=${accountId} AND due_at<=${now} AND EXISTS (SELECT FROM account_event WHERE account_id=b.account_id AND batch_id=b.batch_id AND ${access.fact})) AS "overdueBatches",
     (SELECT coalesce(sum(last_seq-relayed_seq),0)::int FROM device_event_stream s JOIN device d ON d.id=s.device_id WHERE d.account_id=${accountId} AND d.type::text=ANY(${access.channels}::text[])) AS "deviceLag",
     ((SELECT count(*) FROM account_event WHERE account_id=${accountId} AND ${access.fact} AND disposition='quarantined' AND published_at>=${since})+
      (SELECT count(*) FROM device_event e JOIN device d ON d.id=e.device_id WHERE d.account_id=${accountId} AND d.type::text=ANY(${access.channels}::text[]) AND disposition='quarantined' AND published_at>=${since}))::int AS "quarantined24h",
     (SELECT count(*)::int FROM agent_work w WHERE account_id=${accountId} AND ${access.work} AND status='delivered') AS "awaitingConfirmation",
     (SELECT count(*)::int FROM agent_work w WHERE account_id=${accountId} AND ${access.work} AND confirmed_at>=${since}) AS "confirmed24h"
   FROM backlog CROSS JOIN outcomes`,
        tx.$queryRaw<Row[]>`
    SELECT id,event_id AS "eventId",event_type AS "eventType",destination,destination_id AS "destinationId",
      delivery_id AS "deliveryId",blocked_by AS "blockedBy",state,cycle,attempt,http_code AS "httpCode",
      CASE WHEN error ~ '^[a-z_]{1,48}$' THEN error WHEN error IS NOT NULL THEN 'unknown' END AS error,
      at,finished_at AS "finishedAt",next_at AS "nextAt",confirmed_at AS "confirmedAt"
    FROM (${source}) timeline WHERE true ${match} ${cursor}
    ${filter.destinationId ? Prisma.sql`AND destination_id=${filter.destinationId}` : Prisma.empty}
    ${filter.state ? Prisma.sql`AND state=${filter.state}` : Prisma.empty}
    ${filter.httpCode ? Prisma.sql`AND http_code=${filter.httpCode}` : Prisma.empty}
    ${filter.eventType ? Prisma.sql`AND event_type=${filter.eventType}` : Prisma.empty}
    ORDER BY at ${direction},id ${direction} LIMIT ${PAGE + 1}`,
      ]);
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
  const { oldest, ...counts } = summary[0]!;
  return {
    observedAt: now.toISOString(),
    counts,
    oldestPendingAt: oldest?.toISOString() ?? null,
    items: rows.slice(0, PAGE).map((row) => ({
      ...row,
      at: row.at.toISOString(),
      nextAt: row.nextAt?.toISOString() ?? null,
      finishedAt: row.finishedAt?.toISOString() ?? null,
      confirmedAt: row.confirmedAt?.toISOString() ?? null,
    })),
    hasMore: rows.length > PAGE,
  };
}
