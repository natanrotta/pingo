import { injectable } from "tsyringe";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type {
  oauth_client as PrismaOAuthClient,
  oauth_grant as PrismaOAuthGrant,
} from "@generated/prisma/client";
import { OAuthGrant } from "@modules/oauth/domain/entity/oauth-grant.entity";
import type {
  CreateOAuthCodeData,
  IOAuthGrantsRepository,
  NewOAuthTokens,
  OAuthAccessTokenRecord,
  OAuthCodeRecord,
  OAuthRefreshTokenRecord,
} from "@modules/oauth/domain/repository/oauth-grants-repository.interface";
import { toOAuthClientKind } from "./prisma-oauth-clients.repository";

type GrantRow = PrismaOAuthGrant & { client: PrismaOAuthClient };

const tokenRows = (grantId: string, tokens: NewOAuthTokens) => [
  {
    grant_id: grantId,
    kind: "ACCESS" as const,
    token_hash: tokens.accessTokenHash,
    expires_at: tokens.accessExpiresAt,
  },
  {
    grant_id: grantId,
    kind: "REFRESH" as const,
    token_hash: tokens.refreshTokenHash,
    expires_at: tokens.refreshExpiresAt,
  },
];

@injectable()
export class PrismaOAuthGrantsRepository implements IOAuthGrantsRepository {
  private toEntity(row: GrantRow): OAuthGrant {
    return new OAuthGrant({
      id: row.id,
      accountId: row.account_id,
      userId: row.user_id,
      agentId: row.agent_id,
      resource: row.resource,
      client: {
        clientId: row.client.client_id,
        name: row.client.name,
        kind: toOAuthClientKind(row.client.kind),
        uri: row.client.client_uri,
      },
      createdAt: row.created_at,
      lastUsedAt: row.last_used_at,
      revokedAt: row.revoked_at,
    });
  }

  async list(accountId: string): Promise<OAuthGrant[]> {
    try {
      const rows = await prisma.oauth_grant.findMany({
        where: { account_id: accountId, revoked_at: null },
        include: { client: true },
        orderBy: { created_at: "desc" },
      });
      return rows.map((row) => this.toEntity(row));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async revoke(accountId: string, id: string): Promise<boolean> {
    try {
      return await prisma.$transaction(async (tx) => {
        const { count } = await tx.oauth_grant.updateMany({
          where: { id, account_id: accountId, revoked_at: null },
          data: { revoked_at: new Date() },
        });
        if (count === 0) return false;
        await tx.oauth_token.deleteMany({ where: { grant_id: id } });
        return true;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async createCode(data: CreateOAuthCodeData): Promise<void> {
    try {
      await prisma.$transaction([
        // Codes are useless a minute after they are made: the table only ever
        // holds the recent ones.
        prisma.oauth_code.deleteMany({
          where: {
            account_id: data.accountId,
            expires_at: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
          },
        }),
        prisma.oauth_code.create({
          data: {
            code_hash: data.codeHash,
            client_id: data.clientRowId,
            account_id: data.accountId,
            user_id: data.userId,
            agent_id: data.agentId,
            redirect_uri: data.redirectUri,
            code_challenge: data.codeChallenge,
            resource: data.resource,
            expires_at: data.expiresAt,
          },
        }),
      ]);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findCode(codeHash: string): Promise<OAuthCodeRecord | null> {
    try {
      const row = await prisma.oauth_code.findUnique({
        where: { code_hash: codeHash },
        include: { client: { select: { client_id: true } } },
      });
      if (!row) return null;
      return {
        id: row.id,
        clientId: row.client.client_id,
        redirectUri: row.redirect_uri,
        codeChallenge: row.code_challenge,
        resource: row.resource,
        expiresAt: row.expires_at,
        consumedAt: row.consumed_at,
        grantId: row.grant_id,
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async redeemCode(
    codeId: string,
    tokens: NewOAuthTokens,
    now: Date,
  ): Promise<OAuthGrant | null> {
    try {
      return await prisma.$transaction(async (tx) => {
        // The claim: of two exchanges of one code, the second waits for this
        // row and then matches nothing.
        const [code] = await tx.oauth_code.updateManyAndReturn({
          where: { id: codeId, consumed_at: null },
          data: { consumed_at: now },
        });
        if (!code) return null;
        const grant = await tx.oauth_grant.create({
          data: {
            account_id: code.account_id,
            user_id: code.user_id,
            agent_id: code.agent_id,
            client_id: code.client_id,
            resource: code.resource,
          },
          include: { client: true },
        });
        await tx.oauth_code.update({
          where: { id: codeId },
          data: { grant_id: grant.id },
        });
        await tx.oauth_token.createMany({ data: tokenRows(grant.id, tokens) });
        return this.toEntity(grant);
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findRefreshToken(
    tokenHash: string,
  ): Promise<OAuthRefreshTokenRecord | null> {
    try {
      const row = await prisma.oauth_token.findFirst({
        where: { token_hash: tokenHash, kind: "REFRESH" },
        include: { grant: { include: { client: true } } },
      });
      if (!row) return null;
      return {
        id: row.id,
        expiresAt: row.expires_at,
        consumedAt: row.consumed_at,
        grant: this.toEntity(row.grant),
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async rotate(
    refreshTokenId: string,
    grantId: string,
    tokens: NewOAuthTokens,
    now: Date,
  ): Promise<boolean> {
    try {
      return await prisma.$transaction(async (tx) => {
        const { count } = await tx.oauth_token.updateMany({
          where: {
            id: refreshTokenId,
            grant_id: grantId,
            kind: "REFRESH",
            consumed_at: null,
            grant: { revoked_at: null },
          },
          data: { consumed_at: now },
        });
        if (count === 0) return false;
        // The access tokens before this one stop here. The used refresh
        // tokens stay until they would have expired: showing one again is how
        // a stolen copy is noticed.
        await tx.oauth_token.deleteMany({
          where: {
            grant_id: grantId,
            OR: [{ kind: "ACCESS" }, { expires_at: { lt: now } }],
          },
        });
        await tx.oauth_token.createMany({ data: tokenRows(grantId, tokens) });
        return true;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findAccessToken(
    tokenHash: string,
  ): Promise<OAuthAccessTokenRecord | null> {
    try {
      const row = await prisma.oauth_token.findFirst({
        where: {
          token_hash: tokenHash,
          kind: "ACCESS",
          grant: { revoked_at: null, account: { deleted_at: null } },
        },
        include: { grant: { include: { client: true } } },
      });
      return row
        ? { expiresAt: row.expires_at, grant: this.toEntity(row.grant) }
        : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async revokeCompromised(grantId: string): Promise<void> {
    try {
      await prisma.$transaction([
        prisma.oauth_grant.updateMany({
          where: { id: grantId, revoked_at: null },
          data: { revoked_at: new Date() },
        }),
        prisma.oauth_token.deleteMany({ where: { grant_id: grantId } }),
      ]);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async touchLastUsed(
    grantId: string,
    now: Date,
    ifBefore: Date,
  ): Promise<void> {
    try {
      await prisma.oauth_grant.updateMany({
        where: {
          id: grantId,
          OR: [{ last_used_at: null }, { last_used_at: { lt: ifBefore } }],
        },
        data: { last_used_at: now },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
