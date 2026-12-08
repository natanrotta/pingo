import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import { GRANT_LAST_USED_STEP_MS } from "@modules/oauth/constant/oauth";
import { hashOAuthSecret } from "@modules/oauth/application/service/oauth-token.generator";
import type { IOAuthGrantsRepository } from "@modules/oauth/domain/repository/oauth-grants-repository.interface";
import type { McpResource } from "@modules/oauth/domain/value-object/mcp-resource";
import { ForbiddenError, UnauthorizedError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export interface AuthenticateAccessTokenInput {
  token: string;
  /** The MCP URL of the request, built from the API's own public URL. */
  resource: McpResource;
}

/** Who a request with an OAuth access token is. */
export interface OAuthAccess {
  grantId: string;
  accountId: string;
  /** The one agent of the authorization: the connection is this agent. */
  agent: Agent;
}

/**
 * The resource-server side: an access token is accepted only when it is
 * known, not expired, of an authorization that was not revoked, and issued for
 * exactly the MCP URL of this request (RFC 8707). Then the connection is the
 * agent the user chose, and nothing it asks for is done if that agent was
 * deleted or turned off. Read from the database on every request, so a revoke
 * cuts access at once.
 */
@injectable()
export class AuthenticateAccessTokenUseCase {
  constructor(
    @inject(DI_TOKENS.OAuthGrantsRepository)
    private readonly grants: IOAuthGrantsRepository,
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute({
    token,
    resource,
  }: AuthenticateAccessTokenInput): Promise<OAuthAccess> {
    const found = await this.grants.findAccessToken(hashOAuthSecret(token));
    const now = new Date();
    // One answer for unknown, revoked, expired and issued for another URL.
    if (
      !found ||
      found.grant.isRevoked ||
      found.expiresAt <= now ||
      found.grant.resource !== resource.url
    ) {
      throw new UnauthorizedError(
        "Invalid access token",
        undefined,
        ErrorCodes.API_TOKEN_INVALID,
      );
    }
    const { grant } = found;
    const agent = await this.agents.findById(grant.accountId, grant.agentId);
    if (
      !agent ||
      (resource.agentKey !== null && agent.key !== resource.agentKey)
    ) {
      throw new ForbiddenError(
        "This authorization may not use this agent",
        undefined,
        ErrorCodes.AGENT_NOT_ALLOWED,
      );
    }
    if (!agent.active) {
      throw new ForbiddenError(
        "This agent is turned off",
        undefined,
        ErrorCodes.AGENT_INACTIVE,
      );
    }
    // Never delays or fails the request.
    void this.grants
      .touchLastUsed(
        grant.id,
        now,
        new Date(now.getTime() - GRANT_LAST_USED_STEP_MS),
      )
      .catch((error: unknown) => {
        this.logger.warn(
          {
            grantId: grant.id,
            message: error instanceof Error ? error.message : String(error),
          },
          "oauth grant last-used stamp failed",
        );
      });
    return { grantId: grant.id, accountId: grant.accountId, agent };
  }
}
