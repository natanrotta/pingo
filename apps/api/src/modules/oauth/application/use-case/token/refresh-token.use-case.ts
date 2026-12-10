import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type {
  OAuthTokenResponse,
  TokenRequest,
} from "@modules/oauth/application/dto/oauth.dto";
import {
  hashOAuthSecret,
  issueOAuthTokens,
} from "@modules/oauth/application/service/oauth-token.generator";
import type { IOAuthGrantsRepository } from "@modules/oauth/domain/repository/oauth-grants-repository.interface";
import { parseMcpResource } from "@modules/oauth/domain/value-object/mcp-resource";
import { OAuthProtocolError } from "@modules/oauth/domain/value-object/oauth-protocol-error";
import type { AppConfig } from "@shared/provider/app-config.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export type RefreshTokenInput = Extract<
  TokenRequest,
  { grant_type: "refresh_token" }
>;

const invalidGrant = (): OAuthProtocolError =>
  new OAuthProtocolError("invalid_grant", "The refresh token is not valid");

/**
 * The `refresh_token` grant. A refresh token is used once: each use replaces
 * it, and the access token before it stops working. A public client holds no
 * secret, so a refresh token shown twice means someone else has a copy: the
 * whole authorization is revoked, and the platform must ask the user again.
 */
@injectable()
export class RefreshTokenUseCase {
  constructor(
    @inject(DI_TOKENS.OAuthGrantsRepository)
    private readonly grants: IOAuthGrantsRepository,
    @inject(DI_TOKENS.AppConfig)
    private readonly config: AppConfig,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(input: RefreshTokenInput): Promise<OAuthTokenResponse> {
    const token = await this.grants.findRefreshToken(
      hashOAuthSecret(input.refresh_token),
    );
    if (
      !token ||
      token.grant.isRevoked ||
      token.grant.clientId !== input.client_id
    ) {
      throw invalidGrant();
    }
    const { grant } = token;
    if (token.consumedAt) {
      await this.revokeReused(grant.id, grant.accountId);
      throw invalidGrant();
    }
    const now = new Date();
    if (token.expiresAt <= now) throw invalidGrant();
    if (
      input.resource !== undefined &&
      parseMcpResource(this.config.API_PUBLIC_URL, input.resource)?.url !==
        grant.resource
    ) {
      throw new OAuthProtocolError(
        "invalid_target",
        "The resource is not the one of this authorization",
      );
    }

    const { tokens, response } = issueOAuthTokens(now);
    if (!(await this.grants.rotate(token.id, grant.id, tokens, now))) {
      // Two uses of the same token at once: one of them is not the client.
      await this.revokeReused(grant.id, grant.accountId);
      throw invalidGrant();
    }
    return response;
  }

  private async revokeReused(
    grantId: string,
    accountId: string,
  ): Promise<void> {
    await this.grants.revokeCompromised(grantId);
    this.logger.warn(
      { accountId, grantId },
      "oauth refresh token reused: grant revoked",
    );
  }
}
