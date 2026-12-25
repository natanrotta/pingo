import type { RequestHandler } from "express";
import type { PlatformFeature } from "@pingo/shared-types";
import { ForbiddenError } from "@shared/error";
export const activeAccount: RequestHandler = (req, _res, next) => {
  const expected = req.get("X-Account-Id");
  if (!req.auth.active || (expected && expected !== req.auth.accountId))
    return next(new ForbiddenError("Select an authorized account"));
  next();
};
/** The seat needs the feature (any of them, when more than one serves). */
export function requireFeature(
  key: PlatformFeature | PlatformFeature[],
  admin = false,
): RequestHandler {
  const keys = [key].flat();
  return (req, _res, next) => {
    const seat = req.auth.active;
    if (
      !seat ||
      !keys.some((each) => seat.features.includes(each)) ||
      (admin && seat.role !== "ADMIN")
    )
      return next(new ForbiddenError("Module unavailable"));
    next();
  };
}
