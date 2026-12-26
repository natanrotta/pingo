import { consumeBudget } from "@core/database/request-budget";
import { releaseMemberWork } from "@core/database/active-member";
import { userOrigin } from "@modules/activity/domain/value-object/actor";
import { prisma } from "@core/database/prisma/prisma-client";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  TooManyRequestsError,
} from "@shared/error";
import { normalizeSeatFeatures } from "@pingo/shared-types";
import { invitationHash, type Actor, type Invite } from "../domain/invitation";
import type { Prisma } from "@generated/prisma/client";
async function admin(tx: Prisma.TransactionClient, actor: Actor) {
  const seat = await tx.account_membership.findFirst({
    where: {
      user_id: actor.userId,
      account_id: actor.accountId,
      deleted_at: null,
      role: "ADMIN",
      account: { deleted_at: null },
      user: { deleted_at: null, status: "ACTIVE" },
    },
    select: {
      is_owner: true,
      account: { select: { features: { select: { key: true } } } },
    },
  });
  if (!seat) throw new ForbiddenError("Admin required");
  return seat;
}
async function pending(
  tx: Prisma.TransactionClient,
  userId: string,
  token: string,
) {
  const row = await tx.account_invite.findFirst({
    where: {
      token_hash: invitationHash(token),
      status: "PENDING",
      expires_at: { gt: new Date() },
      account: { deleted_at: null },
    },
    include: {
      account: { select: { name: true } },
      features: { select: { key: true } },
    },
  });
  if (
    !row ||
    !(await tx.user.findFirst({
      where: {
        id: userId,
        email: { equals: row.email, mode: "insensitive" },
        email_verified: true,
        status: "ACTIVE",
        deleted_at: null,
      },
    }))
  )
    throw new BadRequestError("Invalid invitation");
  const sender = await admin(tx, {
    userId: row.invited_by,
    accountId: row.account_id,
  });
  if (row.role === "ADMIN" && !sender.is_owner)
    throw new ForbiddenError("Owner required");
  return row;
}
export class TeamRepository {
  async list(
    actor: Actor,
    after: { member?: string; invitation?: string } = {},
  ) {
    const size = 25;
    const where = { account_id: actor.accountId };
    return prisma.$transaction(async (tx) => {
      await admin(tx, actor);
      const members =
        after.member === "end"
          ? []
          : await tx.account_membership.findMany({
              take: size + 1,
              where: {
                ...where,
                deleted_at: null,
                id: { gt: after.member },
                user: { status: "ACTIVE", deleted_at: null },
              },
              select: {
                id: true,
                role: true,
                is_owner: true,
                user: { select: { name: true, email: true } },
                features: { select: { key: true } },
              },
              orderBy: { id: "asc" },
            });
      const invitations =
        after.invitation === "end"
          ? []
          : await tx.account_invite.findMany({
              take: size + 1,
              where: {
                ...where,
                id: { gt: after.invitation },
                status: "PENDING",
                expires_at: { gt: new Date() },
              },
              select: {
                id: true,
                email: true,
                role: true,
                expires_at: true,
                features: { select: { key: true } },
              },
              orderBy: { id: "asc" },
            });
      const cursor = (items: { id: string }[]) =>
        items.length > size ? items[size - 1]!.id : "end";
      const next = { member: cursor(members), invitation: cursor(invitations) };
      return {
        members: members.slice(0, size),
        invitations: invitations.slice(0, size),
        next: next.member === "end" && next.invitation === "end" ? null : next,
      };
    });
  }
  async deliveryFailed(token: string) {
    await prisma.account_invite.updateMany({
      where: { token_hash: invitationHash(token), status: "PENDING" },
      data: { status: "REVOKED" },
    });
  }
  async invite(actor: Actor, input: Invite, token: string) {
    return prisma.$transaction(async (tx) => {
      const sender = await admin(tx, actor);
      if (input.role === "ADMIN" && !sender.is_owner)
        throw new ForbiddenError("Owner required");
      const account_id = actor.accountId;
      const email = input.email.trim().toLowerCase();
      const keys = normalizeSeatFeatures(input.features);
      if (
        keys.length !== input.features.length ||
        keys.some((k) => !sender.account.features.some((f) => f.key === k))
      )
        throw new BadRequestError("Invalid feature selection");
      if (
        await tx.account_membership.findFirst({
          where: {
            account_id,
            deleted_at: null,
            user: { email: { equals: email, mode: "insensitive" } },
          },
        })
      )
        throw new ConflictError("Already a member");
      const previous = await tx.account_invite.findFirst({
        where: { account_id, email, status: "PENDING" },
      });
      if (previous?.role === "ADMIN" && !sender.is_owner)
        throw new ForbiddenError("Owner required");
      if (previous && Date.now() - previous.updated_at.getTime() < 60000)
        throw new TooManyRequestsError("Wait one minute", {
          retryAfter: Math.max(
            1,
            Math.ceil(
              (previous.updated_at.getTime() + 60000 - Date.now()) / 1000,
            ),
          ),
        });
      if (previous)
        await tx.account_invite.update({
          where: { id: previous.id, status: "PENDING" },
          data: {
            status: previous.expires_at <= new Date() ? "EXPIRED" : "REVOKED",
          },
        });
      await consumeBudget(tx, "invitation", account_id);
      await tx.account_invite.create({
        data: {
          account_id,
          email,
          role: input.role,
          invited_by: actor.userId,
          token_hash: invitationHash(token),
          expires_at: new Date(Date.now() + 7 * 86400000),
          features: {
            create: (input.role === "USER" ? keys : []).map((key) => ({ key })),
          },
        },
      });
    });
  }
  async change(
    actor: Actor,
    id: string,
    action: "REMOVE" | "TRANSFER" | "UPDATE",
    role: "ADMIN" | "USER",
    grants: string[],
  ) {
    await prisma.$transaction(async (tx) => {
      const account_id = actor.accountId;
      // Not FOR UPDATE: the event of every message refers to its account, with
      // the chat locked, and this goes on to the chats of who leaves.
      await tx.$queryRaw`SELECT id FROM account WHERE id=${account_id} FOR NO KEY UPDATE`;
      const sender = await admin(tx, actor);
      const member = await tx.account_membership.findFirst({
        where: {
          id,
          account_id,
          deleted_at: null,
          is_owner: false,
          user: { status: "ACTIVE", deleted_at: null },
        },
      });
      if (
        !member ||
        member.user_id === actor.userId ||
        (!sender.is_owner &&
          (member.role === "ADMIN" ||
            role === "ADMIN" ||
            action === "TRANSFER"))
      )
        throw new ForbiddenError("Not permitted");
      const features = normalizeSeatFeatures(grants);
      if (
        features.length !== grants.length ||
        features.some((k) => !sender.account.features.some((f) => f.key === k))
      )
        throw new BadRequestError("Invalid grants");
      if (action === "TRANSFER")
        await tx.account_membership.update({
          where: {
            account_id_user_id: { account_id, user_id: actor.userId },
            is_owner: true,
          },
          data: { is_owner: false, version: { increment: 1 } },
        });
      await tx.account_membership_feature.deleteMany({
        where: { account_id, membership_id: id },
      });
      await tx.account_membership.update({
        where: { id, account_id },
        data: {
          role: action === "TRANSFER" ? "ADMIN" : role,
          is_owner: action === "TRANSFER",
          deleted_at: action === "REMOVE" ? new Date() : null,
          version: { increment: 1 },
        },
      });
      if (action === "UPDATE" && role === "USER")
        await tx.account_membership_feature.createMany({
          data: features.map((key) => ({ account_id, membership_id: id, key })),
        });
      if (action === "REMOVE") {
        await releaseMemberWork(
          tx,
          account_id,
          member.user_id,
          userOrigin(actor.userId),
        );
        await tx.auth_session.updateMany({
          where: { user_id: member.user_id, account_id },
          data: { account_id: null },
        });
      }
    });
  }
  async revoke(actor: Actor, id: string) {
    await prisma.$transaction(async (tx) => {
      const sender = await admin(tx, actor);
      const result = await tx.account_invite.updateMany({
        where: {
          account_id: actor.accountId,
          id,
          status: "PENDING",
          ...(!sender.is_owner && { role: "USER" }),
        },
        data: { status: "REVOKED" },
      });
      if (!result.count) throw new BadRequestError("Invalid invitation");
    });
  }
  async preview(userId: string, token: string) {
    const row = await pending(prisma, userId, token);
    return { name: row.account.name, role: row.role };
  }
  async accept(userId: string, token: string) {
    return prisma.$transaction(async (tx) => {
      const invite = await pending(tx, userId, token);
      const { account_id, role } = invite;
      const locked = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM account WHERE id=${account_id} AND deleted_at IS NULL FOR NO KEY UPDATE`;
      if (!locked.length) throw new ConflictError("Invitation unavailable");
      const claimed = await tx.account_invite.updateMany({
        where: {
          id: invite.id,
          status: "PENDING",
          expires_at: { gt: new Date() },
        },
        data: { status: "ACCEPTED" },
      });
      if (!claimed.count) throw new ConflictError("Invitation unavailable");
      const where = { account_id, user_id: userId };
      const prior = await tx.account_membership.findUnique({
        where: { account_id_user_id: where },
      });
      if (prior && !prior.deleted_at)
        throw new ConflictError("Already a member");
      const member = await tx.account_membership.upsert({
        where: { account_id_user_id: where },
        create: { ...where, role },
        update: {
          role,
          is_owner: false,
          deleted_at: null,
          version: { increment: 1 },
        },
      });
      await tx.account_membership_feature.deleteMany({
        where: { account_id, membership_id: member.id },
      });
      if (role === "USER")
        await tx.account_membership_feature.createMany({
          data: normalizeSeatFeatures(invite.features.map((f) => f.key)).map(
            (key) => ({ account_id, membership_id: member.id, key }),
          ),
        });
      return { accountId: account_id };
    });
  }
}
