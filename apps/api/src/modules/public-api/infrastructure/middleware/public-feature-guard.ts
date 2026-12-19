import { restFeatures } from "../../application/service/rest-features";
import type { RequestHandler } from "express";
import { prisma } from "@core/database/prisma/prisma-client";
import { ForbiddenError } from "@shared/error";
import { boundAgent } from "./mcp-auth.middleware";
import {
  effectiveFeatures,
  normalizeSeatFeatures,
  isFeatureActive,
  type PlatformFeature,
} from "@pingo/shared-types";
export function publicFeatureGuard(mcp: boolean): RequestHandler {
  return async (req, _res, next) => {
    try {
      if (!req.apiAuth) throw new ForbiddenError("Missing account");
      const rows = await prisma.account_feature.findMany({
        where: {
          account_id: req.apiAuth.accountId,
          account: { deleted_at: null },
        },
        select: { key: true },
      });
      let keys = normalizeSeatFeatures(rows.map((r) => r.key));
      if (mcp && boundAgent(_res)) {
        const grant = await prisma.oauth_grant.findFirst({
          where: {
            id: req.apiAuth.tokenId,
            account_id: req.apiAuth.accountId,
            revoked_at: null,
            user: { status: "ACTIVE", deleted_at: null },
          },
          select: { user_id: true },
        });
        const member =
          grant &&
          (await prisma.account_membership.findFirst({
            where: {
              user_id: grant.user_id,
              account_id: req.apiAuth.accountId,
              deleted_at: null,
            },
            select: { role: true, features: { select: { key: true } } },
          }));
        if (!member) throw new ForbiddenError("Membership unavailable");
        keys = effectiveFeatures({
          account: keys,
          role: member.role,
          membership: member.features.map((f) => f.key),
        });
      }
      req.apiAuth = { ...req.apiAuth, features: keys };
      const required: PlatformFeature[] | null = mcp
        ? ["MCP"]
        : restFeatures(req.path);
      if (!required?.every((key) => isFeatureActive(keys, key)))
        throw new ForbiddenError("Module unavailable");
      next();
    } catch (error) {
      next(error);
    }
  };
}
