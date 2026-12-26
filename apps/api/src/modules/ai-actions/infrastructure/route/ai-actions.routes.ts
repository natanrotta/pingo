import { Router } from "express";
import {
  asyncHandler,
  authMiddleware,
  validateRequest,
} from "@core/http/middlewares";
import {
  CreateAgentDTOSchema,
  UpdateAgentDTOSchema,
} from "@modules/ai-actions/application/dto/agent.dto";
import {
  AgentWorkParamsSchema,
  WorkEventsQuery,
  WorkAttemptsQuery,
  ListAgentWorksDTOSchema,
} from "@modules/ai-actions/application/dto/agent-work.dto";
import {
  AdjustAiActionDTOSchema,
  ListAiActionsDTOSchema,
} from "@modules/ai-actions/application/dto/ai-action.dto";
import {
  ConfirmNoticeCodeDTOSchema,
  PreviewNoticeDTOSchema,
  SendNoticeCodeDTOSchema,
  UpdateNoticeSettingsDTOSchema,
} from "@modules/ai-actions/application/dto/notice-settings.dto";
import { UuidParamSchema } from "@shared/dto/common.dto";
import { AgentController } from "../controller/agent.controller";
import { AiActionController } from "../controller/ai-action.controller";
import { NoticeController } from "../controller/notice.controller";
import {
  noticeCodeConfirmRateLimit,
  noticeCodeSendRateLimit,
} from "../middleware/notice-code-rate-limit.middleware";

const aiActionsRoutes = Router();
const agentController = new AgentController();
const actionController = new AiActionController();
const noticeController = new NoticeController();

aiActionsRoutes.use(authMiddleware());

aiActionsRoutes.get(
  "/agents",
  asyncHandler(agentController.list.bind(agentController)),
);
aiActionsRoutes.post(
  "/agents",
  validateRequest({ body: CreateAgentDTOSchema }),
  asyncHandler(agentController.create.bind(agentController)),
);
aiActionsRoutes.patch(
  "/agents/:id",
  validateRequest({ params: UuidParamSchema, body: UpdateAgentDTOSchema }),
  asyncHandler(agentController.update.bind(agentController)),
);
aiActionsRoutes.delete(
  "/agents/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(agentController.remove.bind(agentController)),
);

aiActionsRoutes.get(
  "/agents/:id/works",
  validateRequest({ params: UuidParamSchema, query: ListAgentWorksDTOSchema }),
  asyncHandler(agentController.works.bind(agentController)),
);
aiActionsRoutes.get(
  "/agents/:id/works/:workId/events",
  validateRequest({ params: AgentWorkParamsSchema, query: WorkEventsQuery }),
  asyncHandler(agentController.events.bind(agentController)),
);
aiActionsRoutes.get(
  "/agents/:id/works/:workId/executions",
  validateRequest({ params: AgentWorkParamsSchema, query: WorkAttemptsQuery }),
  asyncHandler(agentController.executions.bind(agentController)),
);
aiActionsRoutes.get(
  "/agents/:id/works/:workId/attempts",
  validateRequest({ params: AgentWorkParamsSchema, query: WorkAttemptsQuery }),
  asyncHandler(agentController.attempts.bind(agentController)),
);
aiActionsRoutes.post(
  "/agents/:id/works/:workId/resend",
  validateRequest({ params: AgentWorkParamsSchema }),
  asyncHandler(agentController.resendWork.bind(agentController)),
);

aiActionsRoutes.get(
  "/summary",
  asyncHandler(actionController.summary.bind(actionController)),
);
// A POST: the filters are lists, too long for a query string.
aiActionsRoutes.post(
  "/actions/list",
  validateRequest({ body: ListAiActionsDTOSchema }),
  asyncHandler(actionController.list.bind(actionController)),
);
aiActionsRoutes.get(
  "/actions/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(actionController.get.bind(actionController)),
);
aiActionsRoutes.post(
  "/actions/:id/assume",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(actionController.assume.bind(actionController)),
);
aiActionsRoutes.post(
  "/actions/:id/approve",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(actionController.approve.bind(actionController)),
);
aiActionsRoutes.post(
  "/actions/:id/refuse",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(actionController.refuse.bind(actionController)),
);
aiActionsRoutes.post(
  "/actions/:id/adjust",
  validateRequest({ params: UuidParamSchema, body: AdjustAiActionDTOSchema }),
  asyncHandler(actionController.adjust.bind(actionController)),
);
aiActionsRoutes.post(
  "/actions/:id/close",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(actionController.close.bind(actionController)),
);
aiActionsRoutes.post(
  "/actions/:id/confirm",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(actionController.confirm.bind(actionController)),
);
aiActionsRoutes.post(
  "/actions/:id/retry",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(actionController.retry.bind(actionController)),
);

aiActionsRoutes.get(
  "/notifications",
  asyncHandler(noticeController.get.bind(noticeController)),
);
aiActionsRoutes.patch(
  "/notifications",
  validateRequest({ body: UpdateNoticeSettingsDTOSchema }),
  asyncHandler(noticeController.update.bind(noticeController)),
);
aiActionsRoutes.post(
  "/notifications/notifier/connect",
  asyncHandler(noticeController.connectNotifier.bind(noticeController)),
);
aiActionsRoutes.get(
  "/notifications/notifier/qr",
  asyncHandler(noticeController.notifierQr.bind(noticeController)),
);
aiActionsRoutes.delete(
  "/notifications/notifier",
  asyncHandler(noticeController.removeNotifier.bind(noticeController)),
);
aiActionsRoutes.post(
  "/notifications/phone/code",
  validateRequest({ body: SendNoticeCodeDTOSchema }),
  noticeCodeSendRateLimit,
  asyncHandler(noticeController.sendCode.bind(noticeController)),
);
aiActionsRoutes.post(
  "/notifications/phone/confirm",
  validateRequest({ body: ConfirmNoticeCodeDTOSchema }),
  noticeCodeConfirmRateLimit,
  asyncHandler(noticeController.confirmCode.bind(noticeController)),
);
aiActionsRoutes.post(
  "/notifications/preview",
  validateRequest({ body: PreviewNoticeDTOSchema }),
  asyncHandler(noticeController.preview.bind(noticeController)),
);

export { aiActionsRoutes };
