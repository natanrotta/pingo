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
 JOIN account_feature channel ON channel.account_id=d.account_id
   AND channel.key=CASE WHEN d.type='WHATSAPP' THEN 'WHATSAPP_QR' ELSE d.type::text END
 JOIN account_feature hooks ON hooks.account_id=d.account_id AND hooks.key='DEVICE_WEBHOOKS'
 WHERE d.id=webhook_delivery.device_id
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
