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
import { verifiesChallenge } from "@modules/oauth/domain/value-object/pkce";
import type { AppConfig } from "@shared/provider/app-config.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export type ExchangeCodeInput = Extract<
  TokenRequest,
  { grant_type: "authorization_code" }
>;

/** One answer for every reason a code is refused: which one it was is nothing
 *  a caller without the code should learn. */
const invalidGrant = (): OAuthProtocolError =>
  new OAuthProtocolError(
    "invalid_grant",
    "The authorization code is not valid",
  );

/**
 * The `authorization_code` grant. The code is exchanged once, by the client it
 * was given to, with the PKCE verifier only that client has, and for the
 * resource it was asked for. The exchange is what creates the authorization
 * listed in "API e MCP". A code shown a second time may have been stolen, so
 * the authorization its first exchange made is revoked.
 */
@injectable()
export class ExchangeCodeUseCase {
  constructor(
    @inject(DI_TOKENS.OAuthGrantsRepository)
    private readonly grants: IOAuthGrantsRepository,
    @inject(DI_TOKENS.AppConfig)
    private readonly config: AppConfig,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(input: ExchangeCodeInput): Promise<OAuthTokenResponse> {
    const code = await this.grants.findCode(hashOAuthSecret(input.code));
    if (!code || code.clientId !== input.client_id) throw invalidGrant();
    // Before the replay: a code seen in a log revokes nothing by itself.
    if (!verifiesChallenge(input.code_verifier, code.codeChallenge)) {
      throw invalidGrant();
    }
    if (code.consumedAt) {
      await this.revokeReplayed(code.grantId);
      throw invalidGrant();
    }
    const now = new Date();
    if (code.expiresAt <= now) throw invalidGrant();
    if (
      input.redirect_uri !== undefined &&
      input.redirect_uri !== code.redirectUri
    ) {
      throw invalidGrant();
    }
    if (
      input.resource !== undefined &&
      parseMcpResource(this.config.API_PUBLIC_URL, input.resource)?.url !==
        code.resource
    ) {
      throw new OAuthProtocolError(
        "invalid_target",
        "The resource is not the one the code was issued for",
      );
    }

    const { tokens, response } = issueOAuthTokens(now);
    const grant = await this.grants.redeemCode(code.id, tokens, now);
    if (!grant) {
      // Another exchange of the same code won the race.
      const used = await this.grants.findCode(hashOAuthSecret(input.code));
      await this.revokeReplayed(used?.grantId ?? null);
      throw invalidGrant();
    }
    this.logger.info(
      { accountId: grant.accountId, grantId: grant.id, agentId: grant.agentId },
      "oauth grant created",
    );
    return response;
  }

  private async revokeReplayed(grantId: string | null): Promise<void> {
    if (!grantId) return;
    await this.grants.revokeCompromised(grantId);
    this.logger.warn({ grantId }, "oauth code replayed: grant revoked");
  }
}
