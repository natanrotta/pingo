import { Router } from "express";
import { z } from "zod";
import {
  asyncHandler,
  authMiddleware,
  validateRequest,
  userRateLimit,
} from "@core/http/middlewares";
import { PlatformRepository } from "./platform-repository";
const store = new PlatformRepository();
export const platformRoutes = Router();
platformRoutes.use(authMiddleware(), userRateLimit);
const keys = z.array(z.string()).max(100);
const params = z.object({ id: z.string().uuid() });
platformRoutes.post(
  "/:id/preview",
  validateRequest({ params, body: z.object({ keys: keys.optional() }) }),
  asyncHandler(async (req, res) =>
    res.json({
      ok: true,
      data: await store.inspect(
        req.auth.userId,
        String(req.params["id"]),
        req.body.keys,
      ),
    }),
  ),
);
platformRoutes.put(
  "/:id",
  validateRequest({
    params,
    body: z.object({
      keys,
      version: z.number().int().nonnegative(),
      confirmed: z.boolean(),
    }),
  }),
  asyncHandler(async (req, res) =>
    res.json({
      ok: true,
      data: await store.inspect(
        req.auth.userId,
        String(req.params["id"]),
        req.body.keys,
        req.body,
      ),
    }),
  ),
);
