import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { UNUSED_CLIENT_TTL_MS } from "@modules/oauth/constant/oauth";
import type { OAuthClientRegistrationResponse } from "@modules/oauth/application/dto/oauth.dto";
import { generateClientId } from "@modules/oauth/application/service/oauth-token.generator";
import type { IOAuthClientsRepository } from "@modules/oauth/domain/repository/oauth-clients-repository.interface";
import { readClientMetadata } from "@modules/oauth/domain/value-object/client-metadata";
import { OAuthProtocolError } from "@modules/oauth/domain/value-object/oauth-protocol-error";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/**
 * Dynamic Client Registration (RFC 7591), open to anyone: a client introduces
 * itself before any user exists. So it grants nothing: a registered client is
 * a name and its redirect URIs, public (no secret is ever issued), and only a
 * signed-in user's consent gives it access. Each registration also forgets the
 * clients nobody authorized in a month, so strangers cannot fill the table.
 */
@injectable()
export class RegisterClientUseCase {
  constructor(
    @inject(DI_TOKENS.OAuthClientsRepository)
    private readonly clients: IOAuthClientsRepository,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(body: unknown): Promise<OAuthClientRegistrationResponse> {
    const metadata = readClientMetadata(body);
    if (typeof metadata === "string") {
      throw new OAuthProtocolError(
        metadata,
        metadata === "invalid_redirect_uri"
          ? "redirect_uris must be https URLs, or http on localhost"
          : "Only public clients using the authorization code are accepted",
      );
    }
    const now = new Date();
    await this.clients.deleteUnused(
      new Date(now.getTime() - UNUSED_CLIENT_TTL_MS),
    );
    const client = await this.clients.createRegistered(
      generateClientId(),
      metadata,
    );
    this.logger.info({ oauthClientId: client.id }, "oauth client registered");
    return {
      client_id: client.clientId,
      client_id_issued_at: Math.floor(now.getTime() / 1000),
      client_name: metadata.name,
      redirect_uris: metadata.redirectUris,
      ...(metadata.clientUri ? { client_uri: metadata.clientUri } : {}),
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    };
  }
}
