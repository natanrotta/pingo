import { Router } from "express";
import { container } from "tsyringe";
import {
  asyncHandler,
  authMiddleware,
  validateRequest,
} from "@core/http/middlewares";
import {
  CreatePipelineGroupDTOSchema,
  UpdatePipelineGroupDTOSchema,
} from "@modules/pipeline/application/dto/pipeline-group.dto";
import {
  CreatePipelineDTOSchema,
  SetPipelineStalledDTOSchema,
  UpdatePipelineDTOSchema,
} from "@modules/pipeline/application/dto/pipeline.dto";
import { SavePipelineStagesDTOSchema } from "@modules/pipeline/application/dto/pipeline-stages.dto";
import {
  BulkDealsDTOSchema,
  CreateDealDTOSchema,
  CreateDealNoteDTOSchema,
  ContactDealsQuery,
  DealFilterDTOSchema,
  ImportDealsDTOSchema,
  ListDealsDTOSchema,
  MoveDealDTOSchema,
  SetDealAssigneeDTOSchema,
  SetDealTagsDTOSchema,
  UpdateDealDTOSchema,
  UpdateDealStatusDTOSchema,
} from "@modules/pipeline/application/dto/deal.dto";
import { CreateLostReasonDTOSchema } from "@modules/pipeline/application/dto/lost-reason.dto";
import {
  SavePipelineWebhookDTOSchema,
  SetPipelineWebhookActiveDTOSchema,
  SetPipelineWebhookAssigneeDTOSchema,
  TestPipelineWebhookDTOSchema,
} from "@modules/pipeline/application/dto/pipeline-webhook.dto";
import { PickerPageQuerySchema, UuidParamSchema } from "@shared/dto/common.dto";
import { DealsController } from "../controller/deals.controller";
import { LostReasonsController } from "../controller/lost-reasons.controller";
import { PipelineGroupsController } from "../controller/pipeline-groups.controller";
import { PipelinesController } from "../controller/pipelines.controller";
import { PipelineWebhooksController } from "../controller/pipeline-webhooks.controller";

const pipelineRoutes = Router();
const groups = container.resolve(PipelineGroupsController);
const pipelines = container.resolve(PipelinesController);
const deals = container.resolve(DealsController);
const lostReasons = container.resolve(LostReasonsController);
const webhooks = container.resolve(PipelineWebhooksController);

pipelineRoutes.use(authMiddleware());

pipelineRoutes.get("/groups", asyncHandler(groups.list.bind(groups)));
pipelineRoutes.post(
  "/groups",
  validateRequest({ body: CreatePipelineGroupDTOSchema }),
  asyncHandler(groups.create.bind(groups)),
);
pipelineRoutes.patch(
  "/groups/:id",
  validateRequest({
    params: UuidParamSchema,
    body: UpdatePipelineGroupDTOSchema,
  }),
  asyncHandler(groups.update.bind(groups)),
);
pipelineRoutes.delete(
  "/groups/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(groups.delete.bind(groups)),
);

pipelineRoutes.post(
  "/pipelines",
  validateRequest({ body: CreatePipelineDTOSchema }),
  asyncHandler(pipelines.create.bind(pipelines)),
);
pipelineRoutes.get(
  "/pipelines/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(pipelines.get.bind(pipelines)),
);
pipelineRoutes.patch(
  "/pipelines/:id",
  validateRequest({ params: UuidParamSchema, body: UpdatePipelineDTOSchema }),
  asyncHandler(pipelines.update.bind(pipelines)),
);
pipelineRoutes.put(
  "/pipelines/:id/stalled",
  validateRequest({
    params: UuidParamSchema,
    body: SetPipelineStalledDTOSchema,
  }),
  asyncHandler(pipelines.setStalled.bind(pipelines)),
);
pipelineRoutes.put(
  "/pipelines/:id/stages",
  validateRequest({
    params: UuidParamSchema,
    body: SavePipelineStagesDTOSchema,
  }),
  asyncHandler(pipelines.saveStages.bind(pipelines)),
);
pipelineRoutes.delete(
  "/pipelines/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(pipelines.delete.bind(pipelines)),
);

// POST for the lists, like `/contacts/list`: the filter carries lists of ids.
pipelineRoutes.post(
  "/pipelines/:id/board",
  validateRequest({ params: UuidParamSchema, body: DealFilterDTOSchema }),
  asyncHandler(deals.board.bind(deals)),
);
pipelineRoutes.post(
  "/pipelines/:id/deals/bulk",
  validateRequest({ params: UuidParamSchema, body: BulkDealsDTOSchema }),
  asyncHandler(deals.bulk.bind(deals)),
);
pipelineRoutes.post(
  "/pipelines/:id/deals/list",
  validateRequest({ params: UuidParamSchema, body: ListDealsDTOSchema }),
  asyncHandler(deals.list.bind(deals)),
);
pipelineRoutes.post(
  "/pipelines/:id/deals",
  validateRequest({ params: UuidParamSchema, body: CreateDealDTOSchema }),
  asyncHandler(deals.create.bind(deals)),
);
pipelineRoutes.post(
  "/pipelines/:id/deals/import",
  validateRequest({ params: UuidParamSchema, body: ImportDealsDTOSchema }),
  asyncHandler(deals.import.bind(deals)),
);
pipelineRoutes.get(
  "/pipelines/:id/webhooks",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(webhooks.list.bind(webhooks)),
);
pipelineRoutes.post(
  "/pipelines/:id/webhooks",
  validateRequest({
    params: UuidParamSchema,
    body: SavePipelineWebhookDTOSchema,
  }),
  asyncHandler(webhooks.create.bind(webhooks)),
);
pipelineRoutes.put(
  "/webhooks/:id",
  validateRequest({
    params: UuidParamSchema,
    body: SavePipelineWebhookDTOSchema,
  }),
  asyncHandler(webhooks.update.bind(webhooks)),
);
pipelineRoutes.patch(
  "/webhooks/:id/active",
  validateRequest({
    params: UuidParamSchema,
    body: SetPipelineWebhookActiveDTOSchema,
  }),
  asyncHandler(webhooks.setActive.bind(webhooks)),
);
pipelineRoutes.get(
  "/webhooks/assignees",
  asyncHandler(webhooks.listAssignees.bind(webhooks)),
);
pipelineRoutes.put(
  "/webhooks/:id/assignee",
  validateRequest({
    params: UuidParamSchema,
    body: SetPipelineWebhookAssigneeDTOSchema,
  }),
  asyncHandler(webhooks.setAssignee.bind(webhooks)),
);
pipelineRoutes.post(
  "/webhooks/:id/test",
  validateRequest({
    params: UuidParamSchema,
    body: TestPipelineWebhookDTOSchema,
  }),
  asyncHandler(webhooks.test.bind(webhooks)),
);
pipelineRoutes.delete(
  "/webhooks/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(webhooks.delete.bind(webhooks)),
);
pipelineRoutes.get(
  "/lost-reasons",
  validateRequest({ query: PickerPageQuerySchema }),
  asyncHandler(lostReasons.list.bind(lostReasons)),
);
pipelineRoutes.post(
  "/lost-reasons",
  validateRequest({ body: CreateLostReasonDTOSchema }),
  asyncHandler(lostReasons.create.bind(lostReasons)),
);
pipelineRoutes.get(
  "/contacts/:id/deals",
  validateRequest({ params: UuidParamSchema, query: ContactDealsQuery }),
  asyncHandler(deals.listOfContact.bind(deals)),
);
pipelineRoutes.get(
  "/deals/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(deals.get.bind(deals)),
);
pipelineRoutes.patch(
  "/deals/:id",
  validateRequest({ params: UuidParamSchema, body: UpdateDealDTOSchema }),
  asyncHandler(deals.update.bind(deals)),
);
pipelineRoutes.patch(
  "/deals/:id/status",
  validateRequest({ params: UuidParamSchema, body: UpdateDealStatusDTOSchema }),
  asyncHandler(deals.updateStatus.bind(deals)),
);
pipelineRoutes.patch(
  "/deals/:id/move",
  validateRequest({ params: UuidParamSchema, body: MoveDealDTOSchema }),
  asyncHandler(deals.move.bind(deals)),
);
pipelineRoutes.put(
  "/deals/:id/tags",
  validateRequest({ params: UuidParamSchema, body: SetDealTagsDTOSchema }),
  asyncHandler(deals.setTags.bind(deals)),
);
pipelineRoutes.put(
  "/deals/:id/assignee",
  validateRequest({ params: UuidParamSchema, body: SetDealAssigneeDTOSchema }),
  asyncHandler(deals.setAssignee.bind(deals)),
);
pipelineRoutes.get(
  "/deals/:id/history",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(deals.history.bind(deals)),
);
pipelineRoutes.post(
  "/deals/:id/notes",
  validateRequest({ params: UuidParamSchema, body: CreateDealNoteDTOSchema }),
  asyncHandler(deals.addNote.bind(deals)),
);
pipelineRoutes.delete(
  "/deals/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(deals.delete.bind(deals)),
);

export { pipelineRoutes };
