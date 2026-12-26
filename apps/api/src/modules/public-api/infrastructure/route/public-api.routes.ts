import { publicFeatureGuard } from "../middleware/public-feature-guard";
import { type RequestHandler, Router } from "express";
import type { z } from "zod";
import { asyncHandler, validateRequest } from "@core/http/middlewares";
import {
  ImportContactsDTOSchema,
  ListContactsDTOSchema,
  TagContactsDTOSchema,
} from "@modules/contacts/application/dto/contact.dto";
import { ListChatsDTOSchema } from "@modules/conversations/application/dto/conversation.dto";
import { GetUpdatesQuerySchema } from "@modules/events/application/dto/device-updates.dto";
import {
  ListInstagramInteractionsDTOSchema,
  ReplyInstagramInteractionDTOSchema,
} from "@modules/instagram/application/dto/instagram.dto";
import {
  DeleteMessageQuerySchema,
  ListChatMessagesPublicDTOSchema,
  MarkChatReadPublicDTOSchema,
  PublicAgentKeyParamSchema,
  PublicDeviceIdParamSchema,
  PublicInteractionParamSchema,
  PublicMessageParamSchema,
  ReactPublicDTOSchema,
  SearchMessagesPublicDTOSchema,
  SendPublicMessageDTOSchema,
} from "@modules/public-api/application/dto/public-message.dto";
import { PublicAgentsController } from "../controller/public-agents.controller";
import { PublicApiController } from "../controller/public-api.controller";
import { PublicContactsController } from "../controller/public-contacts.controller";
import { PublicInteractionController } from "../controller/public-interaction.controller";
import { PublicMediaController } from "../controller/public-media.controller";
import { apiTokenAuthMiddleware } from "../middleware/api-token-auth.middleware";
import { apiTokenRateLimit } from "../middleware/api-token-rate-limit.middleware";
import {
  type ChannelFeature,
  requireDevice,
} from "../middleware/require-device.middleware";
import { requireAccountToken } from "../middleware/require-account-token.middleware";

const publicApiRoutes = Router();
const api = new PublicApiController();
const interactions = new PublicInteractionController();
const media = new PublicMediaController();
const contacts = new PublicContactsController();
const agents = new PublicAgentsController();

// Every route: authenticate the token, limit its rate, then check the device. (No cookies here, so no CSRF: see app.ts.)
publicApiRoutes.use(apiTokenAuthMiddleware());
publicApiRoutes.use(apiTokenRateLimit);
publicApiRoutes.use(publicFeatureGuard(false));

interface DeviceRoute {
  method: "get" | "post" | "delete";
  path: string;
  params?: z.ZodTypeAny;
  body?: z.ZodTypeAny;
  query?: z.ZodTypeAny;
  /** Refused, before anything runs, on a channel without it. */
  feature?: ChannelFeature;
  handler: RequestHandler;
  /** It changes something: only a token of the whole account does it. */
  write?: boolean;
}

/** A route of one device: any type, unless it needs a feature. */
const device = ({
  method,
  path,
  params = PublicDeviceIdParamSchema,
  body,
  query,
  feature,
  write = false,
  handler,
}: DeviceRoute): void => {
  publicApiRoutes[method](
    `/devices/:deviceId${path}`,
    ...(write ? [requireAccountToken()] : []),
    validateRequest({ params, body, query }),
    requireDevice(feature),
    handler,
  );
};

publicApiRoutes.get(
  "/bulk-operations/:id",
  requireAccountToken(),
  asyncHandler(contacts.operation.bind(contacts)),
);
// The account's contacts: they name no device.
publicApiRoutes.post(
  "/contacts/import",
  requireAccountToken(),
  validateRequest({ body: ImportContactsDTOSchema }),
  asyncHandler(contacts.import.bind(contacts)),
);
publicApiRoutes.post(
  "/contacts/list",
  validateRequest({ body: ListContactsDTOSchema }),
  asyncHandler(contacts.list.bind(contacts)),
);
publicApiRoutes.post(
  "/contacts/tag",
  requireAccountToken(),
  validateRequest({ body: TagContactsDTOSchema }),
  asyncHandler(contacts.tag.bind(contacts)),
);
publicApiRoutes.get("/tags", asyncHandler(contacts.listTags.bind(contacts)));

// What an orchestrator reads to give each agent only the tools it may use.
publicApiRoutes.get("/agents", asyncHandler(agents.list.bind(agents)));
publicApiRoutes.get(
  "/agents/:key",
  validateRequest({ params: PublicAgentKeyParamSchema }),
  asyncHandler(agents.get.bind(agents)),
);

publicApiRoutes.get("/devices", asyncHandler(api.listDevices.bind(api)));

device({
  method: "get",
  path: "/updates",
  query: GetUpdatesQuerySchema,
  handler: asyncHandler(api.getUpdates.bind(api)),
});

// Reads are POSTs so that chat ids (a jid can hold a phone number) and
// searches stay out of the URLs.
device({
  method: "post",
  path: "/chats/list",
  body: ListChatsDTOSchema,
  handler: asyncHandler(api.listChats.bind(api)),
});
device({
  method: "post",
  path: "/chats/messages",
  body: ListChatMessagesPublicDTOSchema,
  handler: asyncHandler(api.listMessages.bind(api)),
});
device({
  method: "post",
  path: "/chats/search",
  body: SearchMessagesPublicDTOSchema,
  handler: asyncHandler(api.searchMessages.bind(api)),
});
// The other side sees the ticks: that is an action, not a read.
device({
  method: "post",
  path: "/chats/read",
  write: true,
  body: MarkChatReadPublicDTOSchema,
  feature: "markRead",
  handler: asyncHandler(api.markRead.bind(api)),
});

// 202 = queued, NOT delivered. The Idempotency-Key header is optional.
device({
  method: "post",
  path: "/messages",
  write: true,
  body: SendPublicMessageDTOSchema,
  handler: asyncHandler(api.send.bind(api)),
});
device({
  method: "get",
  path: "/messages/:messageId",
  params: PublicMessageParamSchema,
  handler: asyncHandler(api.getMessage.bind(api)),
});
device({
  method: "delete",
  path: "/messages/:messageId",
  write: true,
  params: PublicMessageParamSchema,
  query: DeleteMessageQuerySchema,
  handler: asyncHandler(api.deleteMessage.bind(api)),
});
// A new send of one that failed: nothing sends it again by itself.
device({
  method: "post",
  path: "/messages/:messageId/resend",
  write: true,
  params: PublicMessageParamSchema,
  handler: asyncHandler(api.resend.bind(api)),
});
device({
  method: "post",
  path: "/messages/:messageId/reactions",
  write: true,
  params: PublicMessageParamSchema,
  body: ReactPublicDTOSchema,
  feature: "react",
  handler: asyncHandler(api.react.bind(api)),
});
device({
  method: "get",
  path: "/messages/:messageId/media",
  params: PublicMessageParamSchema,
  handler: asyncHandler(api.downloadMedia.bind(api)),
});

device({
  method: "get",
  path: "/templates",
  feature: "templates",
  handler: asyncHandler(api.listTemplates.bind(api)),
});

// The device comes from the path: a token reaches only its own.
device({
  method: "post",
  path: "/interactions/list",
  body: ListInstagramInteractionsDTOSchema.omit({ deviceId: true }),
  feature: "comments",
  handler: asyncHandler(interactions.list.bind(interactions)),
});
device({
  method: "get",
  path: "/interactions/:interactionId",
  params: PublicInteractionParamSchema,
  feature: "comments",
  handler: asyncHandler(interactions.get.bind(interactions)),
});
device({
  method: "post",
  path: "/interactions/:interactionId/reply",
  write: true,
  params: PublicInteractionParamSchema,
  body: ReplyInstagramInteractionDTOSchema,
  feature: "comments",
  handler: asyncHandler(interactions.reply.bind(interactions)),
});

// One upload for every channel of the account: no device in the path.
publicApiRoutes.post(
  "/media",
  requireAccountToken(),
  asyncHandler(media.upload.bind(media)),
);

export { publicApiRoutes };
