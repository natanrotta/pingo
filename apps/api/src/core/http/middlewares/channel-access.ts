import type { Request, RequestHandler } from "express";
import {
  DEVICE_TYPES,
  type PlatformFeature,
  type DeviceType,
  type LiveEventDTO,
} from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import { ForbiddenError } from "@shared/error";

export function channelsFor(keys: readonly PlatformFeature[]) {
  return DEVICE_TYPES.filter((type) =>
    keys.includes(type === "WHATSAPP" ? "WHATSAPP_QR" : type),
  );
}

export function canStream(auth: Request["auth"], event: LiveEventDTO) {
  const seat = auth.active;
  if (!seat || seat.id !== auth.accountId) return false;
  if (
    event.deviceId &&
    auth.deviceIds &&
    !auth.deviceIds.includes(event.deviceId)
  )
    return false;
  switch (event.type) {
    case "bulk.progress":
      return (
        (event.bulkUserId === auth.userId ||
          (event.bulkUserId === null && seat.role === "ADMIN")) &&
        seat.features.includes(
          event.bulkKind === "deal" ? "PIPELINE" : "CONTACTS",
        )
      );
    case "deal.updated":
      return seat.features.includes("PIPELINE");
    case "contact_import.progress":
      return seat.features.includes("CONTACT_IMPORTS");
    case "email_campaign.updated":
      return seat.features.includes("EMAIL_MARKETING");
    case "device.updated":
      return (
        seat.features.includes("DEVICES") || seat.features.includes("INBOX")
      );
    case "history_sync.progress":
      return (
        seat.features.includes("WHATSAPP_QR") &&
        seat.features.includes("DEVICES")
      );
    default:
      return seat.features.includes("INBOX");
  }
}

export async function visibleDevices(accountId: string, types: DeviceType[]) {
  if (types.length === DEVICE_TYPES.length) return undefined;
  if (!types.length) return [];
  const rows = await prisma.device.findMany({
    where: { account_id: accountId, type: { in: types } },
    select: { id: true },
  });
  return rows.map((d) => d.id);
}

export const channelAccess: RequestHandler = async (req, _res, next) => {
  try {
    const { accountId, active } = req.auth;
    const types = channelsFor(active?.features ?? []);
    const ids = await visibleDevices(accountId, types);
    if (ids === undefined) return next();
    req.auth.deviceIds = ids;
    const path = req.path.toLowerCase().split("/").filter(Boolean);
    const [root, id, third] = path;
    const denied = () => new ForbiddenError("Channel unavailable");
    if (root === "devices" && id && !ids.includes(id)) throw denied();
    if (
      root === "chats" &&
      req.body?.deviceId &&
      !ids.includes(req.body.deviceId)
    )
      throw denied();
    const device_id = { in: ids };
    const account_id = accountId;
    if (
      root === "media" &&
      id &&
      id !== "avatars" &&
      !(await prisma.message.findFirst({
        where: { id, account_id, device_id },
        select: { id: true },
      }))
    )
      throw denied();
    const chatId =
      root === "media" && id === "avatars"
        ? third
        : root === "chats" &&
            id &&
            !["list", "summary", "messages"].includes(id)
          ? id
          : undefined;
    if (
      chatId &&
      !(await prisma.chat.findFirst({
        where: { id: chatId, account_id, device_id },
        select: { id: true },
      }))
    )
      throw denied();
    if (
      root === "scheduled-messages" &&
      id &&
      !(await prisma.scheduled_message.findFirst({
        where: { id, account_id, device_id },
        select: { id: true },
      }))
    )
      throw denied();
    next();
  } catch (e) {
    next(e);
  }
};
