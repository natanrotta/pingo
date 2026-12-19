import type { Prisma } from "@generated/prisma/client";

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

export async function releaseMemberWork(
  tx: Prisma.TransactionClient,
  account_id: string,
  user_id: string,
) {
  const assigned = { account_id, assignee_user_id: user_id };
  // The chat trigger does not watch assignee changes.
  await tx.$executeRaw`
    WITH released AS (
      UPDATE chat SET assignee_user_id=NULL, updated_at=now()
      WHERE account_id=${account_id} AND assignee_user_id=${user_id} AND deleted_at IS NULL
      RETURNING device_id,id
    )
    SELECT live_event(${account_id},'chat.updated',device_id,id,NULL) FROM released`;
  await tx.deal.updateMany({
    where: { ...assigned, status: "OPEN" },
    data: { assignee_user_id: null },
  });
  await tx.account_invite.updateMany({
    where: { account_id, invited_by: user_id, status: "PENDING" },
    data: { status: "REVOKED" },
  });
  await tx.scheduled_message.updateMany({
    where: {
      account_id,
      created_by_user_id: user_id,
      status: "SCHEDULED",
      claimed_at: null,
    },
    data: { status: "FAILED", error: "MEMBERSHIP_REVOKED" },
  });
  const scope = { account_id, user_id };
  await tx.oauth_code.deleteMany({ where: scope });
  await tx.oauth_grant.updateMany({
    where: { ...scope, revoked_at: null },
    data: { revoked_at: new Date() },
  });
  await tx.oauth_token.deleteMany({ where: { grant: scope } });
}
