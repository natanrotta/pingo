import { createHash } from "node:crypto";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import type { AuthorizationParams } from "@modules/oauth/application/dto/oauth.dto";
import { AuthorizationRequestService } from "@modules/oauth/application/service/authorization-request.service";
import { OAuthClientResolver } from "@modules/oauth/application/service/client-resolver.service";
import {
  DecideConsentUseCase,
  PreviewConsentUseCase,
  StartAuthorizationUseCase,
} from "@modules/oauth/application/use-case/authorization";
import { RegisterClientUseCase } from "@modules/oauth/application/use-case/client";
import {
  ListGrantsUseCase,
  RevokeGrantUseCase,
} from "@modules/oauth/application/use-case/grant";
import {
  AuthenticateAccessTokenUseCase,
  ExchangeCodeUseCase,
  RefreshTokenUseCase,
} from "@modules/oauth/application/use-case/token";
import type { OAuthTokenResponse } from "@modules/oauth/application/dto/oauth.dto";
import { mockAppConfig, mockLoggerProvider } from "@test/mocks";
import { FakeClientMetadataFetcher } from "./fake-client-metadata.fetcher";
import { InMemoryOAuthClientsRepository } from "./in-memory-oauth-clients.repository";
import { InMemoryOAuthGrantsRepository } from "./in-memory-oauth-grants.repository";

export const API_URL = "https://api.test";
export const MCP_URL = `${API_URL}/api/mcp`;
export const REDIRECT_URI = "https://client.example/callback";
export const ACCOUNT_ID = "account-1";
export const USER_ID = "user-1";

/** A PKCE pair as a client makes it. */
export const VERIFIER = "v".repeat(64);
export const CHALLENGE = createHash("sha256")
  .update(VERIFIER)
  .digest("base64url");

/** Every OAuth use case over in-memory repositories, and the steps of a flow. */
export function makeOAuthHarness() {
  const config = mockAppConfig({
    API_PUBLIC_URL: API_URL,
    FRONTEND_URL: "https://app.test",
  });
  const logger = mockLoggerProvider();
  const clients = new InMemoryOAuthClientsRepository();
  const grants = new InMemoryOAuthGrantsRepository(clients);
  const agents = new InMemoryAgentsRepository();
  const fetcher = new FakeClientMetadataFetcher();
  const resolver = new OAuthClientResolver(clients, fetcher);
  const requests = new AuthorizationRequestService(resolver, config);

  const useCases = {
    register: new RegisterClientUseCase(clients, logger),
    start: new StartAuthorizationUseCase(requests, config),
    preview: new PreviewConsentUseCase(requests, agents),
    decide: new DecideConsentUseCase(requests, agents, grants, logger),
    exchange: new ExchangeCodeUseCase(grants, config, logger),
    refresh: new RefreshTokenUseCase(grants, config, logger),
    authenticate: new AuthenticateAccessTokenUseCase(grants, agents, logger),
    list: new ListGrantsUseCase(grants, agents),
    revoke: new RevokeGrantUseCase(grants, logger),
  };

  const registerClient = async (redirectUris = [REDIRECT_URI]) =>
    (
      await useCases.register.execute({
        client_name: "Claude",
        redirect_uris: redirectUris,
      })
    ).client_id;

  const params = (
    clientId: string,
    overrides: AuthorizationParams = {},
  ): AuthorizationParams => ({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    state: "xyz",
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
    resource: MCP_URL,
    ...overrides,
  });

  /** The user says yes: the code the client receives at its redirect URI. */
  const approve = async (
    clientId: string,
    agentId: string,
    overrides: AuthorizationParams = {},
  ): Promise<string> => {
    const { redirectUrl } = await useCases.decide.execute({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      params: params(clientId, overrides),
      decision: "approve",
      agentId,
    });
    return new URL(redirectUrl).searchParams.get("code")!;
  };

  /** A whole flow: a registered client, a consent and the first tokens. */
  const connect = async (
    agentId: string,
    overrides: AuthorizationParams = {},
  ): Promise<{ clientId: string; tokens: OAuthTokenResponse }> => {
    const clientId = await registerClient();
    const code = await approve(clientId, agentId, overrides);
    const tokens = await useCases.exchange.execute({
      grant_type: "authorization_code",
      code,
      client_id: clientId,
      code_verifier: VERIFIER,
      redirect_uri: REDIRECT_URI,
      resource: overrides.resource ?? MCP_URL,
    });
    return { clientId, tokens };
  };

  return {
    config,
    logger,
    clients,
    grants,
    agents,
    fetcher,
    resolver,
    requests,
    ...useCases,
    registerClient,
    params,
    approve,
    connect,
  };
}
