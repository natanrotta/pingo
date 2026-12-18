import { Router } from "express";
import { requireFeature } from "../middlewares/account-access";

// A channel seat authorizes use of that channel. Connection management,
// inbox actions and webhook credentials have independent permissions.
export const channelPermissions = Router();
const routes = channelPermissions;
const manage = requireFeature("DEVICES", true);
routes.post("/devices", requireFeature("WHATSAPP_QR", true));
routes.use(
  ["/devices/:id/webhooks", "/devices/:id/webhook-deliveries"],
  requireFeature("DEVICE_WEBHOOKS", true),
);
routes.use(
  ["/devices/:id/qr", "/devices/:id/pairing-code"],
  requireFeature("WHATSAPP_QR", true),
  manage,
);
routes.use("/history-syncs", requireFeature("DEVICES"));
routes.post("/history-syncs/:id/cancel", manage);
for (const prefix of ["/official", "/instagram"]) {
  routes.use(
    [
      prefix + "/signup",
      prefix + "/setup",
      prefix + "/devices/:id/credentials",
      prefix + "/devices/:id/health-check",
    ],
    manage,
  );
  routes.delete(prefix + "/devices/:id", manage);
  routes.use(
    [prefix + "/devices/:id/chats", prefix + "/devices/:id/media"],
    requireFeature("INBOX"),
  );
}
routes.use("/official/devices/:id/messages", requireFeature("INBOX"));
routes.use(
  ["/instagram/devices/:id/interactions", "/instagram/devices/:id/posts"],
  requireFeature("INBOX"),
  requireFeature("INSTAGRAM_INTERACTIONS"),
);
