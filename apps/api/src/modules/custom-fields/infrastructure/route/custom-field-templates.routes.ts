import { requireFeature } from "@core/http/middlewares/account-access";
import { z } from "zod";
import { selectionIds } from "@shared/util/bulk";
import { Router } from "express";
import {
  asyncHandler,
  authMiddleware,
  validateRequest,
} from "@core/http/middlewares";
import {
  CreateCustomFieldTemplateDTOSchema,
  UpdateCustomFieldTemplateDTOSchema,
} from "@modules/custom-fields/application/dto/custom-field.dto";
import { UuidParamSchema } from "@shared/dto/common.dto";
import { CustomFieldTemplatesController } from "../controller/custom-field-templates.controller";

const customFieldTemplateRoutes = Router();
const controller = new CustomFieldTemplatesController();

customFieldTemplateRoutes.use(authMiddleware());

for (const kind of ["contact", "deal"] as const) {
  customFieldTemplateRoutes.post(
    `/:id/${kind}s`,
    requireFeature(kind === "contact" ? "CONTACTS" : "PIPELINE"),
    validateRequest({
      params: UuidParamSchema,
      body: z
        .object({ ids: selectionIds, action: z.enum(["link", "unlink"]) })
        .strict(),
    }),
    asyncHandler((req, res) => controller.bulk(req, res, kind)),
  );
}

customFieldTemplateRoutes.get(
  "/",
  asyncHandler(controller.list.bind(controller)),
);

customFieldTemplateRoutes.post(
  "/",
  validateRequest({ body: CreateCustomFieldTemplateDTOSchema }),
  asyncHandler(controller.create.bind(controller)),
);

customFieldTemplateRoutes.get(
  "/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(controller.get.bind(controller)),
);

customFieldTemplateRoutes.put(
  "/:id",
  validateRequest({
    params: UuidParamSchema,
    body: UpdateCustomFieldTemplateDTOSchema,
  }),
  asyncHandler(controller.update.bind(controller)),
);

customFieldTemplateRoutes.post(
  "/:id/apply",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(controller.apply.bind(controller)),
);

customFieldTemplateRoutes.post(
  "/:id/archive",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(controller.archive.bind(controller)),
);

customFieldTemplateRoutes.post(
  "/:id/unarchive",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(controller.unarchive.bind(controller)),
);

customFieldTemplateRoutes.delete(
  "/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(controller.delete.bind(controller)),
);

export { customFieldTemplateRoutes };
