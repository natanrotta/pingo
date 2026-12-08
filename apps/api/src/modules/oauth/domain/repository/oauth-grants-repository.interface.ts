import type { OAuthGrant } from "../entity/oauth-grant.entity";

export interface CreateOAuthCodeData {
  codeHash: string;
  /** The row id of the client, not its protocol id. */
  clientRowId: string;
  accountId: string;
  userId: string;
  agentId: string;
  redirectUri: string;
  codeChallenge: string;
  resource: string;
  expiresAt: Date;
}

/** A code as the token endpoint reads it back. */
export interface OAuthCodeRecord {
  id: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  resource: string;
  expiresAt: Date;
  consumedAt: Date | null;
  /** The grant its first exchange made. */
  grantId: string | null;
}

/** The hashes of a new pair of tokens. */
export interface NewOAuthTokens {
  accessTokenHash: string;
  accessExpiresAt: Date;
  refreshTokenHash: string;
  refreshExpiresAt: Date;
}

export interface OAuthRefreshTokenRecord {
  id: string;
  expiresAt: Date;
  consumedAt: Date | null;
  grant: OAuthGrant;
}

export interface OAuthAccessTokenRecord {
  expiresAt: Date;
  grant: OAuthGrant;
}

export interface IOAuthGrantsRepository {
  // ── Tenant-scoped (R1) ──────────────────────────────────────────────────
  /** The authorizations in use, newest first. */
  list(accountId: string): Promise<OAuthGrant[]>;
  /** Stamps the grant and deletes its tokens, access and refresh. False when
   *  the account has no such live grant. */
  revoke(accountId: string, id: string): Promise<boolean>;
  createCode(data: CreateOAuthCodeData): Promise<void>;

  // ── By the secret itself (it is what identifies the account) ─────────────
  findCode(codeHash: string): Promise<OAuthCodeRecord | null>;
  /** Uses the code up and creates its grant with the first pair of tokens, as
   *  one step. Null when the code was already used. */
  redeemCode(
    codeId: string,
    tokens: NewOAuthTokens,
    now: Date,
  ): Promise<OAuthGrant | null>;
  /** A refresh token with its grant, a revoked one too. */
  findRefreshToken(tokenHash: string): Promise<OAuthRefreshTokenRecord | null>;
  /** Uses the refresh token up and replaces every token of its grant by the
   *  new pair, as one step. False when it was already used. */
  rotate(
    refreshTokenId: string,
    grantId: string,
    tokens: NewOAuthTokens,
    now: Date,
  ): Promise<boolean>;
  /** Null for an unknown token, a revoked grant or a deleted account: the
   *  caller cannot tell them apart. */
  findAccessToken(tokenHash: string): Promise<OAuthAccessTokenRecord | null>;
  /** System-triggered: a code or a refresh token was shown twice, and the
   *  token itself named the grant. Never reachable with an id from a request. */
  revokeCompromised(grantId: string): Promise<void>;
  /** Writes nothing when the grant was stamped after `ifBefore`. */
  touchLastUsed(grantId: string, now: Date, ifBefore: Date): Promise<void>;
}
