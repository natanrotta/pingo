import { Router } from "express";
import { z } from "zod";
import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import {
  asyncHandler,
  authMiddleware,
  validateRequest,
  userRateLimit,
} from "@core/http/middlewares";
import { activeAccount } from "@core/http/middlewares/account-access";
import { TeamRepository } from "./team-repository";
import { SendInvitation } from "../application/send-invitation";
const store = new TeamRepository();
export const teamRoutes = Router();
teamRoutes.use(authMiddleware(), userRateLimit);
const body = z.object({ token: z.string().regex(/^[\w-]{43}$/) });
teamRoutes.post(
  "/preview",
  validateRequest({ body }),
  asyncHandler(async (req, res) =>
    res.json({
      ok: true,
      data: await store.preview(req.auth.userId, req.body.token),
    }),
  ),
);
teamRoutes.post(
  "/accept",
  validateRequest({ body }),
  asyncHandler(async (req, res) =>
    res.json({
      ok: true,
      data: await store.accept(req.auth.userId, req.body.token),
    }),
  ),
);
teamRoutes.use(activeAccount);
const cursor = z.union([z.string().uuid(), z.literal("end")]).optional();
const teamPage = z.object({ member: cursor, invitation: cursor }).strict();
teamRoutes.get(
  "/",
  validateRequest({ query: teamPage }),
  asyncHandler(async (req, res) =>
    res.json({
      ok: true,
      data: await store.list(req.auth, req.query as z.infer<typeof teamPage>),
    }),
  ),
);
teamRoutes.post(
  "/invitations",
  validateRequest({
    body: z.object({
      email: z.string().trim().toLowerCase().email().max(254),
      role: z.enum(["USER", "ADMIN"]).default("USER"),
      features: z.array(z.string()).max(64).default([]),
    }),
  }),
  asyncHandler(async (req, res) => {
    const send = new SendInvitation(
      store,
      container.resolve(DI_TOKENS.MailProvider),
      container.resolve(DI_TOKENS.AppConfig),
    );
    await send.execute(req.auth, req.body);
    return res.sendStatus(204);
  }),
);
teamRoutes.delete(
  "/invitations/:id",
  validateRequest({ params: z.object({ id: z.string().uuid() }) }),
  asyncHandler(async (req, res) => {
    await store.revoke(req.auth, String(req.params["id"]));
    return res.sendStatus(204);
  }),
);
teamRoutes.post(
  "/members/:id",
  validateRequest({
    params: z.object({ id: z.string().uuid() }),
    body: z.object({
      action: z.enum(["TRANSFER", "UPDATE", "REMOVE"]),
      role: z.enum(["ADMIN", "USER"]).default("USER"),
      features: z.array(z.string()).max(64).default([]),
    }),
  }),
  asyncHandler(async (req, res) => {
    await store.change(
      req.auth,
      String(req.params["id"]),
      req.body.action,
      req.body.role,
      req.body.features,
    );
    return res.sendStatus(204);
  }),
);
