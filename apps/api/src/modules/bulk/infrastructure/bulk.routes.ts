import { Router, type Request } from "express";
import { prisma } from "@core/database/prisma/prisma-client";
import { asyncHandler, validateRequest } from "@core/http/middlewares";
import { UuidParamSchema } from "@shared/dto/common.dto";
import { summary, summaryColumns } from "./prisma-bulk-store";

export const bulkRoutes = Router();
function visible({ auth: { active, userId, accountId } }: Request) {
  const kinds: string[] = [];
  if (active?.features.includes("CONTACTS")) kinds.push("contact");
  if (active?.features.includes("PIPELINE")) kinds.push("deal");
  return {
    account_id: accountId,
    kind: { in: kinds },
    OR: [
      { user_id: userId },
      ...(active?.role === "ADMIN" ? [{ user_id: null }] : []),
    ],
  };
}
bulkRoutes.get(
  "/",
  asyncHandler(async (req, res) => {
    const rows = await prisma.bulk_operation.findMany({
      where: { ...visible(req), seen_at: null },
      orderBy: [
        { finished_at: { sort: "asc", nulls: "first" } },
        { created_at: "asc" },
      ],
      select: summaryColumns,
      take: 50,
    });
    return res.json({ ok: true, data: rows.map(summary) });
  }),
);
bulkRoutes.post(
  "/:id/seen",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(async (req, res) => {
    await prisma.bulk_operation.updateMany({
      where: {
        ...visible(req),
        id: req.params["id"] as string,
        finished_at: { not: null },
        seen_at: null,
      },
      data: { seen_at: new Date() },
    });
    return res.status(204).end();
  }),
);
