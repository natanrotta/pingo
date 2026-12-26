import { randomUUID } from "node:crypto";
import {
  type AccountEventType,
  type AgentWorkSubjectType,
} from "@pingo/shared-types";
import { Prisma } from "@generated/prisma/client";

/** What happened to one subject of an agent, to be told together. */
export interface GatheredWorkRow {
  agentId: string;
  subjectType: AgentWorkSubjectType;
  subjectId: string;
  /** In order. */
  eventIds: string[];
  /** Theirs, each once, in order. */
  eventTypes: AccountEventType[];
  dueAt: Date;
  /** It is not put off past this moment; null for as long as more comes. */
  gatherUntil: Date | null;
}

const isReleased = Prisma.sql`(agent_work.status = 'held'
  AND 'chat.message_received' = ANY(EXCLUDED.event_types))`;

/**
 * Adds the events to the work each subject is gathering, or opens one, in the
 * transaction that numbers them: none is lost and none is told twice. A new
 * event puts the work off, never past the moment its first one set, and an
 * urgent one brings it forward; one the brake holds stays where it is, unless
 * somebody wrote: whether that waits is for the brake to say again.
 */
export async function gatherAgentWork(
  tx: Prisma.TransactionClient,
  accountId: string,
  works: GatheredWorkRow[],
): Promise<void> {
  if (works.length === 0) return;
  const now = new Date();
  // In one order, so two relays of one account cannot wait for each other.
  const rows = [...works].sort((a, b) =>
    `${a.agentId}${a.subjectId}` < `${b.agentId}${b.subjectId}` ? -1 : 1,
  );
  const saved = await tx.$queryRaw<
    {
      id: string;
      agent_id: string;
      subject_type: string;
      subject_id: string;
      event_count: number;
    }[]
  >`
    INSERT INTO agent_work (id, account_id, agent_id, subject_type, subject_id,
      status, event_count, event_types, due_at, gather_until, created_at, updated_at)
    SELECT w.id, ${accountId}, w.agent_id, w.subject_type, w.subject_id,
      'gathering', w.event_count, string_to_array(w.event_types, ','), w.due_at,
      w.gather_until, ${now}, ${now}
    FROM unnest(
      ${rows.map(() => randomUUID())}::text[],
      ${rows.map((row) => row.agentId)}::text[],
      ${rows.map((row) => row.subjectType)}::text[],
      ${rows.map((row) => row.subjectId)}::text[],
      ${rows.map((row) => row.eventIds.length)}::int[],
      ${rows.map((row) => row.eventTypes.join(","))}::text[],
      ${rows.map((row) => row.dueAt)}::timestamp[],
      ${rows.map((row) => row.gatherUntil)}::timestamp[]
    ) AS w(id, agent_id, subject_type, subject_id, event_count, event_types, due_at,
      gather_until)
    ON CONFLICT (agent_id, subject_type, subject_id)
      WHERE status IN ('gathering', 'held')
    DO UPDATE SET
      event_count = agent_work.event_count + EXCLUDED.event_count,
      event_types = agent_work.event_types || ARRAY(
        SELECT t.type FROM unnest(EXCLUDED.event_types) WITH ORDINALITY AS t(type, place)
        WHERE t.type <> ALL(agent_work.event_types) ORDER BY t.place),
      status = CASE WHEN ${isReleased} THEN 'gathering' ELSE agent_work.status END,
      error = CASE WHEN ${isReleased} THEN NULL ELSE agent_work.error END,
      gather_until = CASE WHEN ${isReleased} THEN EXCLUDED.gather_until
        ELSE LEAST(agent_work.gather_until, EXCLUDED.gather_until) END,
      due_at = CASE
        WHEN ${isReleased} THEN EXCLUDED.due_at
        WHEN agent_work.status = 'held' THEN agent_work.due_at
        ELSE LEAST(EXCLUDED.due_at, agent_work.gather_until, EXCLUDED.gather_until)
      END,
      updated_at = EXCLUDED.updated_at
    RETURNING id, agent_id, subject_type, subject_id, event_count`;

  const linked = rows.flatMap((row) => {
    const work = saved.find(
      (item) =>
        item.agent_id === row.agentId &&
        item.subject_type === row.subjectType &&
        item.subject_id === row.subjectId,
    )!;
    return row.eventIds.map((event_id) => ({ work_id: work.id, event_id }));
  });
  if (linked.length > 0) {
    // Keep every reference. Only the first envelope is limited to 50.
    for (let i = 0; i < linked.length; i += 1000) {
      await tx.agent_work_event.createMany({
        data: linked.slice(i, i + 1000),
        skipDuplicates: true,
      });
    }
  }
}
