import { Router } from "express";
import {
  asyncHandler,
  authMiddleware,
  validateRequest,
} from "@core/http/middlewares";
import {
  RecordTemplateFieldParamsSchema,
  RecordTemplateParamsSchema,
  SaveCustomFieldValuesDTOSchema,
} from "@modules/custom-fields/application/dto/custom-field.dto";
import type { RecordKind } from "@modules/custom-fields/domain/value-object/record-kind";
import { UuidParamSchema } from "@shared/dto/common.dto";
import { RecordCustomFieldsController } from "../controller/record-custom-fields.controller";

/** Mounted under the record's own path, `:id` included. */
function routesOf(kind: RecordKind): Router {
  const routes = Router({ mergeParams: true });
  const controller = new RecordCustomFieldsController(kind);

  routes.use(authMiddleware());

  routes.get(
    "/",
    validateRequest({ params: UuidParamSchema }),
    asyncHandler(controller.get.bind(controller)),
  );

  routes.put(
    "/values",
    validateRequest({
      params: UuidParamSchema,
      body: SaveCustomFieldValuesDTOSchema,
    }),
    asyncHandler(controller.saveValues.bind(controller)),
  );

  routes.put(
    "/templates/:templateId",
    validateRequest({ params: RecordTemplateParamsSchema }),
    asyncHandler(controller.link.bind(controller)),
  );

  routes.delete(
    "/templates/:templateId",
    validateRequest({ params: RecordTemplateParamsSchema }),
    asyncHandler(controller.unlink.bind(controller)),
  );

  routes.put(
    "/templates/:templateId/version",
    validateRequest({ params: RecordTemplateParamsSchema }),
    asyncHandler(controller.upgrade.bind(controller)),
  );

  routes.delete(
    "/templates/:templateId/fields/:fieldId",
    validateRequest({ params: RecordTemplateFieldParamsSchema }),
    asyncHandler(controller.hideField.bind(controller)),
  );

  return routes;
}

export const contactCustomFieldRoutes = routesOf("contact");
export const dealCustomFieldRoutes = routesOf("deal");
