import { bounded } from "@core/database/bounded-read";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { Prisma } from "@generated/prisma/client";
import { notACarrier } from "@core/database/reaction-carrier";
import type {
  DailyActivity,
  DailyActivityQuery,
  ReportPeriod,
  ResponseTimes,
  ResponseTimeStats,
} from "@modules/conversations/domain/repository/conversations-repository.interface";
/** What a report counts as a message of the conversation: not a reaction or
 *  a delete (carriers), not a system notice, not a comment or a mention of a
 *  post, and not a send that failed. As `core/database/chat-activity.ts`,
 *  except for the failed send, which reached nobody. */
const countsInReports = (alias: "m"): Prisma.Sql => Prisma.sql`
  ${notACarrier(alias)}
  AND ${Prisma.raw(alias)}.content_type <> 'system'
  AND COALESCE(${Prisma.raw(alias)}.wa_message_id, '') NOT LIKE 'comment:%'
  AND COALESCE(${Prisma.raw(alias)}.wa_message_id, '') NOT LIKE 'mention:%'
  AND (${Prisma.raw(alias)}.type = 'INBOUND'
    OR ${Prisma.raw(alias)}.status IS DISTINCT FROM 'FAILED')`;

/** The devices a report reads, by the account: `message` is read through its
 *  index `(device_id, occurred_at, id)`. */
const reportDevices = (
  accountId: string,
  deviceId: string | undefined,
): Prisma.Sql =>
  deviceId
    ? Prisma.sql`(SELECT id FROM device WHERE account_id = ${accountId} AND id = ${deviceId})`
    : Prisma.sql`(SELECT id FROM device WHERE account_id = ${accountId})`;

interface ResponseTimeRow {
  device_id: string | null;
  is_total: boolean;
  answered: number;
  waiting: number;
  average: number | null;
  median: number | null;
}

const statsOf = (row: ResponseTimeRow | undefined): ResponseTimeStats => ({
  answered: row?.answered ?? 0,
  waiting: row?.waiting ?? 0,
  averageSeconds: row?.average ?? null,
  medianSeconds: row?.median ?? null,
});

export async function responseTimes(
  accountId: string,
  { from, to, deviceId }: ReportPeriod & { deviceId?: string | undefined },
): Promise<ResponseTimes> {
  try {
    // A turn is a run of messages of one side; the start of the next turn
    // of a chat is the answer to this one.
    const rows = await bounded(
      (tx) => tx.$queryRaw<ResponseTimeRow[]>`
        WITH counted AS (
          SELECT m.id, m.chat_id, m.device_id, m.type, m.occurred_at,
                 lag(m.type) OVER turn AS previous
          FROM message m
          JOIN chat c ON c.id = m.chat_id
          WHERE m.account_id = ${accountId}
            AND m.device_id IN ${reportDevices(accountId, deviceId)}
            AND m.occurred_at >= ${from}::timestamp
            AND c.account_id = ${accountId}
            AND c.deleted_at IS NULL
            AND NOT c.is_group
            AND ${countsInReports("m")}
          WINDOW turn AS (PARTITION BY m.chat_id ORDER BY m.occurred_at, m.id)
        ),
        turns AS (
          SELECT device_id, type, occurred_at,
                 lead(occurred_at) OVER (
                   PARTITION BY chat_id ORDER BY occurred_at, id) AS answered_at
          FROM counted
          WHERE previous IS DISTINCT FROM type
        ),
        waits AS (
          SELECT device_id,
                 EXTRACT(EPOCH FROM answered_at - occurred_at)::float8 AS seconds
          FROM turns
          WHERE type = 'INBOUND' AND occurred_at < ${to}::timestamp
        )
        SELECT device_id,
               (GROUPING(device_id) = 1) AS is_total,
               count(seconds)::int AS answered,
               (count(*) - count(seconds))::int AS waiting,
               avg(seconds)::float8 AS average,
               (percentile_cont(0.5) WITHIN GROUP (ORDER BY seconds))::float8 AS median
        FROM waits
        GROUP BY GROUPING SETS ((device_id), ())
        ORDER BY device_id`,
    );
    return {
      total: statsOf(rows.find((row) => row.is_total)),
      byDevice: rows.flatMap((row) =>
        row.is_total || row.device_id === null
          ? []
          : [{ deviceId: row.device_id, ...statsOf(row) }],
      ),
    };
  } catch (error) {
    throw mapPrismaError(error);
  }
}

export async function dailyActivity(
  accountId: string,
  { from, to, timeZone, deviceId }: DailyActivityQuery,
): Promise<DailyActivity[]> {
  try {
    // `occurred_at` is UTC without a zone. Grouped by position: the day's
    // expression carries a parameter, which Postgres would not match twice.
    return await bounded(
      (tx) => tx.$queryRaw<DailyActivity[]>`
        SELECT m.device_id AS "deviceId",
               to_char(
                 m.occurred_at AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone},
                 'YYYY-MM-DD') AS day,
               count(DISTINCT m.chat_id)::int AS chats,
               (count(*) FILTER (WHERE m.type = 'INBOUND'))::int AS inbound,
               (count(*) FILTER (WHERE m.type = 'OUTBOUND'))::int AS outbound
        FROM message m
        JOIN chat c ON c.id = m.chat_id
        WHERE m.account_id = ${accountId}
          AND m.device_id IN ${reportDevices(accountId, deviceId)}
          AND m.occurred_at >= ${from}::timestamp
          AND m.occurred_at < ${to}::timestamp
          AND c.account_id = ${accountId}
          AND c.deleted_at IS NULL
          AND ${countsInReports("m")}
        GROUP BY 1, 2
        ORDER BY 2, 1`,
    );
  } catch (error) {
    throw mapPrismaError(error);
  }
}
