import type { DependencyContainer } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { AuthorizationRequestService } from "@modules/oauth/application/service/authorization-request.service";
import { OAuthClientResolver } from "@modules/oauth/application/service/client-resolver.service";
import type { IClientMetadataFetcher } from "@modules/oauth/domain/provider/client-metadata-fetcher.interface";
import type { IOAuthClientsRepository } from "@modules/oauth/domain/repository/oauth-clients-repository.interface";
import type { IOAuthGrantsRepository } from "@modules/oauth/domain/repository/oauth-grants-repository.interface";
import { HttpClientMetadataFetcher } from "@modules/oauth/infrastructure/provider/http-client-metadata.fetcher";
import { PrismaOAuthClientsRepository } from "@modules/oauth/infrastructure/repository/prisma-oauth-clients.repository";
import { PrismaOAuthGrantsRepository } from "@modules/oauth/infrastructure/repository/prisma-oauth-grants.repository";

/** DI wiring of OAuth: the authorization server of the MCP connections. */
export function registerOAuthModule(container: DependencyContainer): void {
  container.registerSingleton<IOAuthClientsRepository>(
    DI_TOKENS.OAuthClientsRepository,
    PrismaOAuthClientsRepository,
  );
  container.registerSingleton<IOAuthGrantsRepository>(
    DI_TOKENS.OAuthGrantsRepository,
    PrismaOAuthGrantsRepository,
  );
  container.registerSingleton<IClientMetadataFetcher>(
    DI_TOKENS.ClientMetadataFetcher,
    HttpClientMetadataFetcher,
  );
  container.register(DI_TOKENS.OAuthClientResolver, {
    useClass: OAuthClientResolver,
  });
  container.register(DI_TOKENS.AuthorizationRequestService, {
    useClass: AuthorizationRequestService,
  });
}
