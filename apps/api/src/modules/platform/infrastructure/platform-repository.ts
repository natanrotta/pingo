import { prisma } from "@core/database/prisma/prisma-client";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@shared/error";
import { featureSelection } from "../domain/feature-selection";
export class PlatformRepository {
  async inspect(
    userId: string,
    accountId: string,
    selection?: string[],
    commit?: { version: number; confirmed: boolean },
  ) {
    return prisma.$transaction(async (tx) => {
      const operator = await tx.$queryRaw<
        { user_id: string }[]
      >`SELECT user_id FROM platform_operator WHERE user_id=${userId} FOR SHARE`;
      if (!operator.length)
        throw new ForbiddenError("Platform operator required");
      const account = await tx.account.findFirst({
        where: { id: accountId, deleted_at: null },
        select: {
          name: true,
          feature_version: true,
          features: { select: { key: true } },
        },
      });
      if (!account) throw new NotFoundError("Account unavailable");
      const history =
        account.feature_version > 0
          ? await tx.account_feature_change.findUnique({
              where: {
                account_id_version: {
                  account_id: accountId,
                  version: account.feature_version,
                },
              },
              select: { previous: true },
            })
          : null;
      const current = account.features.map((f) => f.key);
      const change = featureSelection(current, selection ?? current);
      const where = { account_id: accountId, key: { in: change.revoked } };
      const members = await tx.account_membership_feature.findMany({
        where,
        select: { membership_id: true },
        distinct: ["membership_id"],
      });
      const invitations = await tx.account_invite_feature.findMany({
        where: {
          ...where,
          invite: { status: "PENDING", expires_at: { gt: new Date() } },
        },
        select: { invite_id: true },
        distinct: ["invite_id"],
      });
      const preview = {
        accountId,
        name: account.name,
        version: account.feature_version,
        ...change,
        rollbackKeys: history?.previous ?? null,
        affectedMembers: members.length,
        affectedInvitations: invitations.length,
      };
      if (!commit) return preview;
      if (change.removed.length && !commit.confirmed)
        throw new BadRequestError("Confirm removal");
      if (commit.version !== account.feature_version)
        throw new ConflictError("Reload account features");
      if (!change.added.length && !change.removed.length) return preview;
      const updated = await tx.account.updateMany({
        where: {
          id: accountId,
          feature_version: commit.version,
          deleted_at: null,
        },
        data: { feature_version: { increment: 1 } },
      });
      if (updated.count !== 1)
        throw new ConflictError("Reload account features");
      await tx.account_membership_feature.deleteMany({ where });
      await tx.account_invite_feature.deleteMany({ where });
      await tx.account_feature.deleteMany({
        where: { account_id: accountId, key: { in: change.removed } },
      });
      if (change.added.length)
        await tx.account_feature.createMany({
          data: change.added.map((key) => ({ key, account_id: accountId })),
        });
      await tx.account_feature_change.create({
        data: {
          account_id: accountId,
          version: commit.version + 1,
          operator_id: userId,
          previous: change.previous,
          selected: change.selected,
        },
      });
      return {
        ...preview,
        rollbackKeys: change.previous,
        version: commit.version + 1,
      };
    });
  }
}
