import type { Prisma } from "@generated/prisma/client";

export interface AgentDeliveryRow {
  agentId: string;
  cycle: number;
  dispatchId: string;
  attempts: number;
  /** `workLine` of the subject: what waits on one goes in order. */
  line: string;
  eventId: string;
  type: string;
  body: object;
}

/** Puts a body in the line of an agent's URL, in the transaction of the work
 *  it carries. One that went before goes again as new, with the same id. */
export async function queueAgentDelivery(
  tx: Prisma.TransactionClient,
  {
    agentId,
    dispatchId,
    line,
    eventId,
    type,
    body,
    cycle,
    attempts,
  }: AgentDeliveryRow,
): Promise<void> {
  const now = new Date();
  const data = {
    hook: line,
    dispatch_id: dispatchId,
    event_type: type,
    payload: JSON.stringify(body),
    status: "PENDING" as const,
    cycle,
    attempts,
    last_status_code: null,
    last_error: null,
    next_attempt_at: now,
    created_at: now,
  };
  await tx.webhook_delivery.upsert({
    where: { agent_id_event_id: { agent_id: agentId, event_id: eventId } },
    create: { ...data, agent_id: agentId, event_id: eventId, event_seq: 0 },
    update: data,
  });
}

/** What the agent, or one line of it, is not to be sent any more. */
export async function dropAgentDeliveries(
  tx: Prisma.TransactionClient,
  agentId: string,
  line?: string,
): Promise<void> {
  await tx.webhook_delivery.deleteMany({
    where: {
      agent_id: agentId,
      status: "PENDING",
      ...(line !== undefined && { hook: line }),
    },
  });
}
