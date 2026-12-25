import { releaseMemberWork } from "@core/database/active-member";
import { userOrigin } from "@modules/activity/domain/value-object/actor";
import { ConflictError } from "@shared/error";
import { injectable } from "tsyringe";
import type { UserAvatarRef } from "@pingo/shared-types";
import { User } from "@modules/user/domain/entity/user.entity";
import {
  IUserRepository,
  CreateUserData,
  UpdateUserData,
  SignUpTransactionData,
  SignUpTransactionResult,
  SetTokenData,
} from "@modules/user/domain/repository/user-repository.interface";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import {
  executeSignUpTransaction,
  provisionAccountForUser,
} from "./user-signup.transaction";
import { user as PrismaUser } from "@generated/prisma/client";
import type { UserStatus } from "@modules/user/domain/value-object/user-status";

@injectable()
export class PrismaUserRepository implements IUserRepository {
  private toEntity(data: PrismaUser): User {
    return new User({
      id: data.id,
      accountId: data.account_id,
      name: data.name,
      email: data.email,
      password: data.password,
      googleId: data.google_id,
      status: data.status as UserStatus,
      emailVerified: data.email_verified,
      // `user_avatar_ref_chk` keeps it in the list.
      avatarRef: data.avatar_ref as UserAvatarRef,
      language: data.language,
      tokenVersion: data.token_version,
      tokenExpiresAt: data.token_expires_at,
      refreshTokenHash: data.refresh_token_hash,
      refreshTokenExpiresAt: data.refresh_token_expires_at,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
      deletedAt: data.deleted_at,
    });
  }

  async findById(id: string): Promise<User | null> {
    try {
      // Soft delete is the default (R2): a soft-deleted user is not found. This
      // also keeps the read-aside cache from ever holding a deleted user.
      const user = await prisma.user.findFirst({
        where: { id, deleted_at: null },
      });
      return user ? this.toEntity(user) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findByEmail(email: string): Promise<User | null> {
    try {
      const user = await prisma.user.findUnique({ where: { email } });
      return user ? this.toEntity(user) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findByGoogleId(googleId: string): Promise<User | null> {
    try {
      const user = await prisma.user.findUnique({
        where: { google_id: googleId },
      });
      return user ? this.toEntity(user) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findByRefreshTokenHash(hash: string): Promise<User | null> {
    try {
      const user = await prisma.user.findUnique({
        where: { refresh_token_hash: hash },
      });
      return user ? this.toEntity(user) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async create(data: CreateUserData): Promise<User> {
    try {
      // Every user belongs to an account (BASELINE R1). MVP is 1:1 — this
      // admin-create path shares the account provisioning with signup.
      const user = await prisma.$transaction(async (tx) => {
        const accountId = await provisionAccountForUser(tx, data.name);
        return tx.user.create({
          data: {
            account_id: accountId,
            memberships: {
              create: { account_id: accountId, role: "ADMIN", is_owner: true },
            },
            name: data.name,
            email: data.email,
            password: data.password ?? null,
            status: data.status as "ACTIVE" | "PENDING" | undefined,
          },
        });
      });
      return this.toEntity(user);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async update(id: string, data: UpdateUserData): Promise<User> {
    try {
      const user = await prisma.user.update({
        where: { id },
        data: {
          ...(data.name !== undefined && { name: data.name }),
          ...(data.email !== undefined && { email: data.email }),
          ...(data.password !== undefined && { password: data.password }),
          ...(data.status !== undefined && {
            status: data.status as "ACTIVE" | "PENDING",
          }),
          ...(data.language !== undefined && { language: data.language }),
          ...(data.avatarRef !== undefined && { avatar_ref: data.avatarRef }),
        },
      });
      return this.toEntity(user);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async softDelete(id: string): Promise<void> {
    try {
      await prisma.$transaction(async (tx) => {
        // Serialize ownership changes and invitation acceptance with account closure.
        // Not FOR UPDATE: see `TeamRepository`.
        await tx.$queryRaw`SELECT id FROM account WHERE id IN (SELECT account_id FROM account_membership WHERE user_id=${id} AND deleted_at IS NULL) ORDER BY id FOR NO KEY UPDATE`;
        const owned = await tx.account_membership.findMany({
          where: { user_id: id, is_owner: true, deleted_at: null },
          select: { account_id: true },
        });
        const ids = owned.map((m) => m.account_id);
        const deleted_at = new Date();
        if (ids.length) {
          if (
            await tx.account_membership.findFirst({
              where: {
                account_id: { in: ids },
                user_id: { not: id },
                deleted_at: null,
              },
              select: { id: true },
            })
          )
            throw new ConflictError(
              "Transfer ownership before deleting your profile",
            );
          await tx.account.updateMany({
            where: { id: { in: ids } },
            data: { deleted_at },
          });
          await tx.account_feature.deleteMany({
            where: { account_id: { in: ids } },
          });
        }
        const memberships = await tx.account_membership.findMany({
          where: { user_id: id, deleted_at: null },
          select: { account_id: true },
        });
        await tx.account_membership.updateMany({
          where: { user_id: id, deleted_at: null },
          data: { deleted_at, version: { increment: 1 } },
        });
        for (const seat of memberships)
          await releaseMemberWork(tx, seat.account_id, id, userOrigin(id));
        await tx.auth_session.deleteMany({ where: { user_id: id } });
        await tx.user.update({
          where: { id },
          data: {
            deleted_at,
            refresh_token_hash: null,
            refresh_token_expires_at: null,
            token_version: { increment: 1 },
          },
        });
      });
    } catch (error) {
      if (error instanceof ConflictError) throw error;
      throw mapPrismaError(error);
    }
  }

  async resetPassword(id: string, tokenId: string, password: string) {
    return prisma.$transaction(async (tx) => {
      const active = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM "user" WHERE id=${id} AND status='ACTIVE' AND deleted_at IS NULL AND password IS NOT NULL FOR UPDATE`;
      if (!active.length) return false;
      const now = new Date();
      const claimed = await tx.password_reset_token.updateMany({
        where: {
          id: tokenId,
          user_id: id,
          used_at: null,
          expires_at: { gt: now },
        },
        data: { used_at: now },
      });
      if (!claimed.count) return false;
      await tx.user.update({
        where: { id },
        data: {
          password,
          token_version: { increment: 1 },
          refresh_token_hash: null,
          refresh_token_expires_at: null,
        },
      });
      await tx.password_reset_token.updateMany({
        where: { user_id: id, used_at: null },
        data: { used_at: now },
      });
      await tx.auth_session.deleteMany({ where: { user_id: id } });
      await tx.login_challenge.deleteMany({ where: { user_id: id } });
      return true;
    });
  }

  async incrementTokenVersion(id: string): Promise<void> {
    try {
      await prisma.user.update({
        where: { id },
        data: { token_version: { increment: 1 } },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async markEmailVerified(id: string): Promise<void> {
    try {
      await prisma.user.update({
        where: { id },
        data: { email_verified: true },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async setRefreshTokenHash(
    id: string,
    hash: string,
    expiresAt: Date,
  ): Promise<void> {
    try {
      await prisma.user.update({
        where: { id },
        data: { refresh_token_hash: hash, refresh_token_expires_at: expiresAt },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async clearRefreshToken(id: string): Promise<void> {
    try {
      await prisma.user.update({
        where: { id },
        data: { refresh_token_hash: null, refresh_token_expires_at: null },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async signUpTransaction(
    data: SignUpTransactionData,
  ): Promise<SignUpTransactionResult> {
    return executeSignUpTransaction(data);
  }

  async setTokenData(id: string, data: SetTokenData): Promise<void> {
    try {
      const seats = await prisma.account_membership.findMany({
        where: { user_id: id, deleted_at: null, account: { deleted_at: null } },
        take: 2,
        select: { account_id: true },
      });
      await prisma.auth_session.create({
        data: {
          id: data.sessionId,
          user_id: id,
          account_id: seats.length === 1 ? seats[0]?.account_id : null,
          token_version: data.tokenVersion,
          refresh_hash: data.refreshTokenHash,
          expires_at: data.refreshTokenExpiresAt,
        },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async linkGoogleId(id: string, googleId: string): Promise<User> {
    try {
      const user = await prisma.user.update({
        where: { id },
        data: { google_id: googleId, email_verified: true },
      });
      return this.toEntity(user);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findAccountLanguage(accountId: string): Promise<string | null> {
    try {
      const user = await prisma.user.findFirst({
        where: {
          memberships: {
            some: { account_id: accountId, is_owner: true, deleted_at: null },
          },
          deleted_at: null,
        },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: { language: true },
      });
      return user?.language ?? null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findAccountUserId(accountId: string): Promise<string | null> {
    try {
      const user = await prisma.user.findFirst({
        where: {
          memberships: {
            some: { account_id: accountId, is_owner: true, deleted_at: null },
          },
          deleted_at: null,
        },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: { id: true },
      });
      return user?.id ?? null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
