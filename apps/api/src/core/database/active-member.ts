import type { Prisma } from "@generated/prisma/client";
import {
  type AssigneeTarget,
  type ChangeOrigin,
  inBatch,
} from "@modules/activity/domain/value-object/actor";
import { releaseChats, releaseDeals } from "./release-work";
import { tellScheduledMessages } from "./scheduled-message-events";

// Keep the seat until the assignment commits. Removal waits, then unassigns
// pending work in that account. The user's original account grants no rights.
export async function lockMember(
  tx: Prisma.TransactionClient,
  accountId: string,
  userId: string,
) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
  SELECT m.id FROM account_membership m JOIN "user" u ON u.id=m.user_id
  WHERE m.account_id=${accountId} AND m.user_id=${userId} AND m.deleted_at IS NULL
  AND u.status='ACTIVE' AND u.deleted_at IS NULL FOR SHARE OF m`;
  return rows.length > 0;
}

/** The same for an agent: it is on, and stays so until the assignment commits. */
async function lockAgent(
  tx: Prisma.TransactionClient,
  accountId: string,
  agentId: string,
) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
  SELECT id FROM agent WHERE id=${agentId} AND account_id=${accountId}
  AND active AND deleted_at IS NULL FOR SHARE`;
  return rows.length > 0;
}

/** Whether work can be given to it now, held as such until the commit. */
export const lockAssignee = (
  tx: Prisma.TransactionClient,
  accountId: string,
  target: NonNullable<AssigneeTarget>,
): Promise<boolean> =>
  target.type === "user"
    ? lockMember(tx, accountId, target.userId)
    : lockAgent(tx, accountId, target.agentId);

export async function releaseMemberWork(
  tx: Prisma.TransactionClient,
  account_id: string,
  user_id: string,
  origin: ChangeOrigin,
) {
  const holder = { type: "user", userId: user_id } as const;
  const batch = inBatch(origin);
  await releaseChats(tx, account_id, holder, batch);
  await releaseDeals(tx, account_id, holder, batch, { status: "OPEN" });
  await tx.account_invite.updateMany({
    where: { account_id, invited_by: user_id, status: "PENDING" },
    data: { status: "REVOKED" },
  });
  const reason = "MEMBERSHIP_REVOKED";
  const unsent = await tx.scheduled_message.updateManyAndReturn({
    where: {
      account_id,
      created_by_user_id: user_id,
      status: "SCHEDULED",
      claimed_at: null,
    },
    data: { status: "FAILED", error: reason },
    select: { id: true },
  });
  await tellScheduledMessages(
    tx,
    account_id,
    unsent.map(({ id }) => id),
    { type: "scheduled_message.failed", reason },
    batch,
  );
  const scope = { account_id, user_id };
  await tx.oauth_code.deleteMany({ where: scope });
  await tx.oauth_grant.updateMany({
    where: { ...scope, revoked_at: null },
    data: { revoked_at: new Date() },
  });
  await tx.oauth_token.deleteMany({ where: { grant: scope } });
}
