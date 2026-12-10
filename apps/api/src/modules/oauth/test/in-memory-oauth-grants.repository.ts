import { randomUUID } from "node:crypto";
import {
  OAuthGrant,
  type OAuthGrantProps,
} from "@modules/oauth/domain/entity/oauth-grant.entity";
import type {
  CreateOAuthCodeData,
  IOAuthGrantsRepository,
  NewOAuthTokens,
  OAuthAccessTokenRecord,
  OAuthCodeRecord,
  OAuthRefreshTokenRecord,
} from "@modules/oauth/domain/repository/oauth-grants-repository.interface";
import type { InMemoryOAuthClientsRepository } from "./in-memory-oauth-clients.repository";

interface StoredCode extends CreateOAuthCodeData {
  id: string;
  consumedAt: Date | null;
  grantId: string | null;
}

interface StoredToken {
  id: string;
  grantId: string;
  kind: "access" | "refresh";
  hash: string;
  expiresAt: Date;
  consumedAt: Date | null;
}

/** In-memory codes, grants and tokens for specs, with the same single-use
 *  rules as the database. */
export class InMemoryOAuthGrantsRepository implements IOAuthGrantsRepository {
  readonly codes = new Map<string, StoredCode>();
  readonly grants = new Map<string, OAuthGrantProps>();
  readonly tokens: StoredToken[] = [];
  /** Accounts that were deleted: their tokens stop authenticating. */
  readonly deletedAccounts = new Set<string>();

  constructor(private readonly clients: InMemoryOAuthClientsRepository) {}

  private clientOf(rowId: string) {
    const client = [...this.clients.rows.values()].find(
      (row) => row.id === rowId,
    );
    if (!client) throw new Error(`no client ${rowId}`);
    return client;
  }

  private store(grantId: string, tokens: NewOAuthTokens): void {
    this.tokens.push(
      {
        id: randomUUID(),
        grantId,
        kind: "access",
        hash: tokens.accessTokenHash,
        expiresAt: tokens.accessExpiresAt,
        consumedAt: null,
      },
      {
        id: randomUUID(),
        grantId,
        kind: "refresh",
        hash: tokens.refreshTokenHash,
        expiresAt: tokens.refreshExpiresAt,
        consumedAt: null,
      },
    );
  }

  private drop(keep: (token: StoredToken) => boolean): void {
    this.tokens.splice(0, this.tokens.length, ...this.tokens.filter(keep));
  }

  private grant(id: string): OAuthGrant {
    return new OAuthGrant(this.grants.get(id)!);
  }

  async list(accountId: string): Promise<OAuthGrant[]> {
    return [...this.grants.values()]
      .filter((row) => row.accountId === accountId && row.revokedAt === null)
      .reverse()
      .map((row) => new OAuthGrant(row));
  }

  async revoke(accountId: string, id: string): Promise<boolean> {
    const row = this.grants.get(id);
    if (!row || row.accountId !== accountId || row.revokedAt) return false;
    await this.revokeCompromised(id);
    return true;
  }

  async createCode(data: CreateOAuthCodeData): Promise<void> {
    this.codes.set(data.codeHash, {
      ...data,
      id: randomUUID(),
      consumedAt: null,
      grantId: null,
    });
  }

  async findCode(codeHash: string): Promise<OAuthCodeRecord | null> {
    const code = this.codes.get(codeHash);
    if (!code) return null;
    return {
      id: code.id,
      clientId: this.clientOf(code.clientRowId).clientId,
      redirectUri: code.redirectUri,
      codeChallenge: code.codeChallenge,
      resource: code.resource,
      expiresAt: code.expiresAt,
      consumedAt: code.consumedAt,
      grantId: code.grantId,
    };
  }

  async redeemCode(
    codeId: string,
    tokens: NewOAuthTokens,
    now: Date,
  ): Promise<OAuthGrant | null> {
    const code = [...this.codes.values()].find((item) => item.id === codeId);
    if (!code || code.consumedAt) return null;
    const client = this.clientOf(code.clientRowId);
    const id = randomUUID();
    this.grants.set(id, {
      id,
      accountId: code.accountId,
      userId: code.userId,
      agentId: code.agentId,
      resource: code.resource,
      client: {
        clientId: client.clientId,
        name: client.name,
        kind: client.kind,
        uri: client.clientUri,
      },
      createdAt: now,
      lastUsedAt: null,
      revokedAt: null,
    });
    this.clients.used.add(client.id);
    code.consumedAt = now;
    code.grantId = id;
    this.store(id, tokens);
    return this.grant(id);
  }

  async findRefreshToken(
    tokenHash: string,
  ): Promise<OAuthRefreshTokenRecord | null> {
    const token = this.tokens.find(
      (item) => item.hash === tokenHash && item.kind === "refresh",
    );
    if (!token) return null;
    return {
      id: token.id,
      expiresAt: token.expiresAt,
      consumedAt: token.consumedAt,
      grant: this.grant(token.grantId),
    };
  }

  async rotate(
    refreshTokenId: string,
    grantId: string,
    tokens: NewOAuthTokens,
    now: Date,
  ): Promise<boolean> {
    const token = this.tokens.find((item) => item.id === refreshTokenId);
    if (
      !token ||
      token.consumedAt ||
      token.grantId !== grantId ||
      this.grants.get(grantId)?.revokedAt
    ) {
      return false;
    }
    token.consumedAt = now;
    this.drop(
      (item) =>
        item.grantId !== grantId ||
        (item.kind === "refresh" && item.expiresAt >= now),
    );
    this.store(grantId, tokens);
    return true;
  }

  async findAccessToken(
    tokenHash: string,
  ): Promise<OAuthAccessTokenRecord | null> {
    const token = this.tokens.find(
      (item) => item.hash === tokenHash && item.kind === "access",
    );
    const row = token && this.grants.get(token.grantId);
    if (!token || !row || row.revokedAt) return null;
    if (this.deletedAccounts.has(row.accountId)) return null;
    return { expiresAt: token.expiresAt, grant: new OAuthGrant(row) };
  }

  async revokeCompromised(grantId: string): Promise<void> {
    const row = this.grants.get(grantId);
    if (row && !row.revokedAt) {
      this.grants.set(grantId, { ...row, revokedAt: new Date() });
    }
    this.drop((item) => item.grantId !== grantId);
  }

  async touchLastUsed(
    grantId: string,
    now: Date,
    ifBefore: Date,
  ): Promise<void> {
    const row = this.grants.get(grantId);
    if (row && (row.lastUsedAt === null || row.lastUsedAt < ifBefore)) {
      this.grants.set(grantId, { ...row, lastUsedAt: now });
    }
  }
}
