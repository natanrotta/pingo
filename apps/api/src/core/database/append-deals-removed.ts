import { Prisma } from "@generated/prisma/client";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";

/** `deal.removed` for every deal of a pipeline or of some contacts, before the
 *  write that takes them away with it: in one INSERT, for there may be
 *  thousands. They are held first, on their own, so one deleted meanwhile is
 *  told once and one moved meanwhile is read in its new stage: joined to the
 *  stage in the same statement that waits, it would match neither. */
export async function appendDealsRemoved(
  tx: Prisma.TransactionClient,
  accountId: string,
  of: { pipelineId: string } | { contactIds: string[] },
  { actor, source, aiActionId, batchId }: ChangeOrigin,
): Promise<void> {
  const which =
    "pipelineId" in of
      ? Prisma.sql`d.pipeline_id = ${of.pipelineId}`
      : Prisma.sql`d.contact_id = ANY(${of.contactIds}::text[])`;
  const where = Prisma.sql`d.account_id = ${accountId} AND ${which}`;
  await tx.$executeRaw`
    SELECT 1 FROM deal d WHERE ${where} ORDER BY d.id FOR UPDATE`;
  await tx.$executeRaw`
    INSERT INTO account_event (id, account_id, type, deal_id, pipeline_id,
      contact_id, actor_user_id, actor_agent_id, source, ai_action_id, batch_id,
      assignee_user_id, assignee_agent_id, payload, occurred_at)
    SELECT gen_random_uuid()::text, d.account_id, 'deal.removed', d.id,
      d.pipeline_id, d.contact_id,
      ${actor?.type === "user" ? actor.userId : null},
      ${actor?.type === "agent" ? actor.agentId : null},
      ${source}, ${aiActionId ?? null}, ${batchId ?? null},
      d.assignee_user_id, d.assignee_agent_id,
      jsonb_build_object('pipelineName', p.name, 'stageName', s.name),
      ${new Date()}::timestamp
    FROM deal d
    JOIN pipeline p ON p.id = d.pipeline_id
    JOIN pipeline_stage s ON s.id = d.stage_id
    WHERE ${where}`;
}
