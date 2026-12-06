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
  UpdatePipelineDTOSchema,
} from "@modules/pipeline/application/dto/pipeline.dto";
import { SavePipelineStagesDTOSchema } from "@modules/pipeline/application/dto/pipeline-stages.dto";
import { UuidParamSchema } from "@shared/dto/common.dto";
import { PipelineGroupsController } from "../controller/pipeline-groups.controller";
import { PipelinesController } from "../controller/pipelines.controller";

const pipelineRoutes = Router();
const groups = container.resolve(PipelineGroupsController);
const pipelines = container.resolve(PipelinesController);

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

export { pipelineRoutes };
