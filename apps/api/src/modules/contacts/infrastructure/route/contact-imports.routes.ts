import { Router } from "express";
import { container } from "tsyringe";
import {
  asyncHandler,
  authMiddleware,
  validateRequest,
} from "@core/http/middlewares";
import { uploadCsv } from "@core/http/middlewares/upload.middleware";
import {
  ListContactImportsDTOSchema,
  StartContactImportDTOSchema,
} from "@modules/contacts/application/dto/contact-import.dto";
import { UuidParamSchema } from "@shared/dto/common.dto";
import { ContactImportsController } from "../controller/contact-imports.controller";

/** `/contacts/imports`: mounted before `/contacts`, whose `/:id` would take
 *  these paths. */
const contactImportRoutes = Router();
const controller = container.resolve(ContactImportsController);

contactImportRoutes.use(authMiddleware());

contactImportRoutes.post(
  "/",
  uploadCsv,
  asyncHandler(controller.create.bind(controller)),
);

contactImportRoutes.get(
  "/",
  validateRequest({ query: ListContactImportsDTOSchema }),
  asyncHandler(controller.list.bind(controller)),
);

contactImportRoutes.get(
  "/active",
  asyncHandler(controller.active.bind(controller)),
);

contactImportRoutes.get(
  "/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(controller.get.bind(controller)),
);

contactImportRoutes.post(
  "/:id/start",
  validateRequest({
    params: UuidParamSchema,
    body: StartContactImportDTOSchema,
  }),
  asyncHandler(controller.start.bind(controller)),
);

contactImportRoutes.post(
  "/:id/cancel",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(controller.cancel.bind(controller)),
);

contactImportRoutes.delete(
  "/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(controller.delete.bind(controller)),
);

export { contactImportRoutes };
