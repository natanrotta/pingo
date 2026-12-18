import { prisma } from "@core/database/prisma/prisma-client";
import { canReadFeatureOptions, effectiveFeatures } from "@pingo/shared-types";
import type { SessionStore } from "../../domain/repository/session-store";
export class PrismaSessionStore implements SessionStore {
  async revoke(id: string, userId: string) {
    await prisma.auth_session.deleteMany({ where: { id, user_id: userId } });
  }
  async read(id: string, userId: string, version: number) {
    const row = await prisma.auth_session.findFirst({
      where: {
        id,
        user_id: userId,
        token_version: version,
        expires_at: { gt: new Date() },
        user: { deleted_at: null, status: "ACTIVE", token_version: version },
      },
      select: {
        account_id: true,
        user: {
          select: {
            memberships: {
              where: { deleted_at: null, account: { deleted_at: null } },
              orderBy: { account_id: "asc" },
              select: {
                role: true,
                is_owner: true,
                features: { select: { key: true } },
                account: {
                  select: {
                    id: true,
                    name: true,
                    features: { select: { key: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!row) return null;
    const accounts = row.user.memberships.map((m) => {
      const access = {
        role: m.role,
        account: m.account.features.map((f) => f.key),
        membership: m.features.map((f) => f.key),
      };
      return {
        id: m.account.id,
        name: m.account.name,
        role: m.role,
        owner: m.is_owner,
        features: effectiveFeatures(access),
        tagOptions: canReadFeatureOptions(access, "TAGS"),
      };
    });
    return { accounts, active: accounts.find((a) => a.id === row.account_id) };
  }
  async select(id: string, userId: string, accountId: string) {
    const result = await prisma.auth_session.updateMany({
      where: {
        id,
        user_id: userId,
        expires_at: { gt: new Date() },
        user: {
          memberships: {
            some: {
              account_id: accountId,
              deleted_at: null,
              account: { deleted_at: null },
            },
          },
        },
      },
      data: { account_id: accountId },
    });
    return result.count === 1;
  }
  async rotate(hash: string, next: string, expires: Date) {
    const [session] = await prisma.$queryRaw<
      { userId: string; tokenVersion: number; sessionId: string }[]
    >`
 UPDATE auth_session s SET refresh_hash=${next},expires_at=${expires}
 FROM "user" u WHERE s.user_id=u.id AND s.refresh_hash=${hash} AND s.expires_at>now()
 AND s.token_version=u.token_version AND u.status='ACTIVE' AND u.deleted_at IS NULL
 RETURNING s.id AS "sessionId",s.user_id AS "userId",s.token_version AS "tokenVersion"`;
    return session ?? null;
  }
}
