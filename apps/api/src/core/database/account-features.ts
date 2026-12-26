import { DEVICE_TYPES, type PlatformFeature } from "@pingo/shared-types";
import { Prisma } from "@generated/prisma/client";
import { ForbiddenError } from "@shared/error";
export const hasModules = (
  ...keys: PlatformFeature[]
): Prisma.accountWhereInput => ({
  deleted_at: null,
  AND: keys.map((key) => ({ features: { some: { key } } })),
});
export const activeDevice = (
  ...keys: PlatformFeature[]
): Prisma.deviceWhereInput => ({
  OR: DEVICE_TYPES.map((type) => ({
    type,
    account: hasModules(...keys, type === "WHATSAPP" ? "WHATSAPP_QR" : type),
  })),
});
export const canDeliverWebhook = Prisma.sql`EXISTS (
 SELECT 1 FROM device d
 JOIN account a ON a.id=d.account_id AND a.deleted_at IS NULL
 JOIN account_feature channel ON channel.account_id=d.account_id
   AND channel.key=CASE WHEN d.type='WHATSAPP' THEN 'WHATSAPP_QR' ELSE d.type::text END
 JOIN account_feature hooks ON hooks.account_id=d.account_id AND hooks.key='DEVICE_WEBHOOKS'
 WHERE d.id=webhook_delivery.device_id
)`;
/** The same for a webhook of the account, which can also be paused, and for
 *  an agent. */
export const canDeliverToAccount = Prisma.sql`EXISTS (
 SELECT 1 FROM account_webhook w
 JOIN account a ON a.id=w.account_id AND a.deleted_at IS NULL
 JOIN account_feature hooks ON hooks.account_id=w.account_id AND hooks.key='DEVICE_WEBHOOKS'
 WHERE w.id=webhook_delivery.account_webhook_id AND w.paused_at IS NULL
)`;
export const canDeliverToAgent = Prisma.sql`EXISTS (
 SELECT 1 FROM agent g
 JOIN account a ON a.id=g.account_id AND a.deleted_at IS NULL
 JOIN account_feature actions ON actions.account_id=g.account_id AND actions.key='AI_ACTIONS'
 JOIN account_feature mcp ON mcp.account_id=g.account_id AND mcp.key='MCP'
 WHERE g.id=webhook_delivery.agent_id AND g.deleted_at IS NULL
   AND g.active AND g.queue_paused_at IS NULL
)`;
export async function requireChannel(
  tx: Prisma.TransactionClient,
  accountId: string,
  key: PlatformFeature,
) {
  const rows = await tx.$queryRaw<
    { key: string }[]
  >`SELECT key FROM account_feature WHERE account_id=${accountId} AND key=${key} FOR KEY SHARE`;
  if (!rows.length) throw new ForbiddenError("Channel unavailable");
}

// A webhook may have resolved its target before an operator disabled it.
// Hold the grants until the inbound transaction commits. Removing a grant
// then either wins before this read or waits for this write to finish.
export async function lockInboundChannel(
  tx: Prisma.TransactionClient,
  deviceId: string,
  channel: "WHATSAPP_OFFICIAL" | "INSTAGRAM" | "INSTAGRAM_INTERACTIONS",
) {
  const type = channel === "INSTAGRAM_INTERACTIONS" ? "INSTAGRAM" : channel;
  const rows = await tx.$queryRaw<{ key: string }[]>`
    SELECT f.key FROM device d
    JOIN account a ON a.id=d.account_id AND a.deleted_at IS NULL
    JOIN account_feature f ON f.account_id=a.id
    WHERE d.id=${deviceId} AND d.type::text=${type}
      AND f.key IN (${type}, ${channel})
    ORDER BY f.key FOR KEY SHARE OF f`;
  return rows.length === (channel === type ? 1 : 2);
}
