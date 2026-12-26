import type { AssigneeDTO, DeviceType } from "@pingo/shared-types";
import type { Prisma } from "@generated/prisma/client";
import {
  type AssigneeTarget,
  type ChangeOrigin,
  inBatch,
} from "@modules/activity/domain/value-object/actor";
import { assignedPayload } from "@modules/activity/domain/value-object/assignment";
import { appendAccountEvents } from "./append-account-event";

type Holder = NonNullable<AssigneeTarget>;

const columnOf = (holder: Holder) =>
  holder.type === "agent"
    ? { assignee_agent_id: holder.agentId }
    : { assignee_user_id: holder.userId };

/** Who the target is, by the name of now. One deleted keeps its name: what it
 *  had is told as leaving it. */
export async function assigneeSnapshot(
  tx: Prisma.TransactionClient,
  accountId: string,
  target: AssigneeTarget,
): Promise<AssigneeDTO | null> {
  if (!target) return null;
  if (target.type === "agent") {
    const agent = await tx.agent.findFirst({
      where: { id: target.agentId, account_id: accountId },
      select: { id: true, name: true, color: true },
    });
    return agent && { type: "agent", ...agent };
  }
  const user = await tx.user.findUnique({
    where: { id: target.userId },
    select: { id: true, name: true },
  });
  return user && { type: "user", ...user };
}

/** The deals of somebody who left are with nobody, each with its event. */
export async function releaseDeals(
  tx: Prisma.TransactionClient,
  accountId: string,
  holder: Holder,
  origin: ChangeOrigin,
  where: Prisma.dealWhereInput = {},
): Promise<number> {
  const released = await tx.deal.updateManyAndReturn({
    where: { ...where, account_id: accountId, ...columnOf(holder) },
    data: { assignee_user_id: null, assignee_agent_id: null },
    select: { id: true, pipeline_id: true, contact_id: true },
  });
  if (released.length === 0) return 0;
  const from = await assigneeSnapshot(tx, accountId, holder);
  const batch = inBatch(origin);
  await appendAccountEvents(
    tx,
    released.map((deal) => ({
      accountId,
      type: "deal.assigned",
      dealId: deal.id,
      pipelineId: deal.pipeline_id,
      contactId: deal.contact_id,
      origin: batch,
      payload: assignedPayload(origin.actor, null, from),
    })),
  );
  return released.length;
}

/** The live chats of somebody who left are with nobody, each with its event;
 *  the open inbox is told here, for `chat_live` does not watch the assignee. */
export async function releaseChats(
  tx: Prisma.TransactionClient,
  accountId: string,
  holder: Holder,
  origin: ChangeOrigin,
): Promise<number> {
  const userId = holder.type === "user" ? holder.userId : null;
  const agentId = holder.type === "agent" ? holder.agentId : null;
  const released = await tx.$queryRaw<
    {
      id: string;
      device_id: string;
      contact_id: string | null;
      type: DeviceType;
      is_group: boolean;
    }[]
  >`
    WITH released AS (
      UPDATE chat SET assignee_user_id = NULL, assignee_agent_id = NULL,
        updated_at = now()
      WHERE account_id = ${accountId} AND deleted_at IS NULL
        AND (assignee_user_id = ${userId} OR assignee_agent_id = ${agentId})
      RETURNING id, device_id, contact_id, type, is_group)
    SELECT id, device_id, contact_id, type::text AS type, is_group,
      live_event(${accountId}, 'chat.updated', device_id, id, NULL)::text
    FROM released`;
  if (released.length === 0) return 0;
  const from = await assigneeSnapshot(tx, accountId, holder);
  const batch = inBatch(origin);
  await appendAccountEvents(
    tx,
    released.map((chat) => ({
      accountId,
      type: "chat.assigned",
      chatId: chat.id,
      contactId: chat.contact_id,
      origin: batch,
      payload: {
        ...assignedPayload(origin.actor, null, from),
        channel: chat.type,
        chatId: chat.id,
        deviceId: chat.device_id,
        isGroup: chat.is_group,
      },
    })),
  );
  return released.length;
}
