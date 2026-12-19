import { consumeBudget } from "@core/database/request-budget";
import { prisma } from "@core/database/prisma/prisma-client";
import { asyncHandler } from "./async-handler.middleware";

// Applied after schema validation and before account lookup, including unknown emails.
export const identityBudget = (purpose: "password" | "recovery") =>
  asyncHandler(async (req, _res, next) => {
    await consumeBudget(prisma, purpose, req.body.email);
    next();
  });
