import { inject, injectable } from "tsyringe";
import type { OAuthConsentDecisionResponseDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import { OAUTH_CODE_TTL_MS } from "@modules/oauth/constant/oauth";
import type { ConsentDecisionDTO } from "@modules/oauth/application/dto/oauth.dto";
import type { AuthorizationRequestService } from "@modules/oauth/application/service/authorization-request.service";
import { generateOAuthSecret } from "@modules/oauth/application/service/oauth-token.generator";
import type { IOAuthGrantsRepository } from "@modules/oauth/domain/repository/oauth-grants-repository.interface";
import { ConflictError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export interface DecideConsentInput extends ConsentDecisionDTO {
  accountId: string;
  userId: string;
}

/**
 * The user's answer on the consent screen. A yes binds the connection to one
 * agent of the account and hands the client a code, good for one minute and
 * one exchange. A request for an agent's own MCP URL is approved only as that
 * agent. Either way the answer is the address the browser goes to next.
 */
@injectable()
export class DecideConsentUseCase {
  constructor(
    @inject(DI_TOKENS.AuthorizationRequestService)
    private readonly requests: AuthorizationRequestService,
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.OAuthGrantsRepository)
    private readonly grants: IOAuthGrantsRepository,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute({
    accountId,
    userId,
    params,
    decision,
    agentId,
  }: DecideConsentInput): Promise<OAuthConsentDecisionResponseDTO> {
    const { client, redirectUri, state, codeChallenge, resource } =
      await this.requests.require(params);

    if (decision === "deny") {
      this.logger.info(
        { accountId, userId, oauthClientId: client.id },
        "oauth authorization denied",
      );
      return {
        redirectUrl: this.requests.redirectBack(redirectUri, state, {
          error: "access_denied",
        }),
      };
    }

    const agent = agentId
      ? await this.agents.findById(accountId, agentId)
      : null;
    if (
      !agent ||
      !agent.active ||
      (resource.agentKey !== null && agent.key !== resource.agentKey)
    ) {
      throw new ConflictError(
        "This agent cannot be the one of this connection",
        undefined,
        ErrorCodes.OAUTH_AGENT_UNAVAILABLE,
      );
    }

    const code = generateOAuthSecret("code");
    await this.grants.createCode({
      codeHash: code.hash,
      clientRowId: client.id,
      accountId,
      userId,
      agentId: agent.id,
      redirectUri,
      codeChallenge,
      resource: resource.url,
      expiresAt: new Date(Date.now() + OAUTH_CODE_TTL_MS),
    });
    this.logger.info(
      { accountId, userId, oauthClientId: client.id, agentId: agent.id },
      "oauth authorization approved",
    );
    return {
      redirectUrl: this.requests.redirectBack(redirectUri, state, {
        code: code.value,
      }),
    };
  }
}
