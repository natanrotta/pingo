import type { McpReferenceDTO } from "@pingo/shared-types";
import { httpClient } from "@/core/http/httpClient";
import type { AccountRepository } from "@/modules/account/domain/repositories/AccountRepository";
import type {
  ApiToken,
  CreateApiTokenInput,
  CreatedApiToken,
} from "@/modules/account/domain/entities/ApiToken";
import type {
  OAuthAuthorizationParams,
  OAuthConsentDecisionInput,
  OAuthConsentDecisionResult,
  OAuthConsentPreview,
  OAuthGrant,
} from "@/modules/account/domain/entities/OAuth";

export class HttpAccountRepository implements AccountRepository {
  getMcpReference(signal?: AbortSignal): Promise<McpReferenceDTO> {
    return httpClient.get<never, McpReferenceDTO>("/developer/mcp", {
      signal,
    });
  }

  listApiTokens(signal?: AbortSignal): Promise<ApiToken[]> {
    return httpClient.get<never, ApiToken[]>("/account/api-tokens", { signal });
  }

  createApiToken(input: CreateApiTokenInput): Promise<CreatedApiToken> {
    return httpClient.post<CreateApiTokenInput, CreatedApiToken>(
      "/account/api-tokens",
      input,
    );
  }

  revokeApiToken(id: string): Promise<void> {
    return httpClient.delete<never, void>(`/account/api-tokens/${id}`);
  }

  previewOAuthConsent(
    params: OAuthAuthorizationParams,
    signal?: AbortSignal,
  ): Promise<OAuthConsentPreview> {
    // A POST: the request never goes into a URL the API would log.
    return httpClient.post<
      { params: OAuthAuthorizationParams },
      OAuthConsentPreview
    >("/oauth/consent/preview", { params }, { signal });
  }

  decideOAuthConsent(
    input: OAuthConsentDecisionInput,
  ): Promise<OAuthConsentDecisionResult> {
    return httpClient.post<
      OAuthConsentDecisionInput,
      OAuthConsentDecisionResult
    >("/oauth/consent", input);
  }

  listOAuthGrants(signal?: AbortSignal): Promise<OAuthGrant[]> {
    return httpClient.get<never, OAuthGrant[]>("/oauth/grants", { signal });
  }

  revokeOAuthGrant(id: string): Promise<void> {
    return httpClient.delete<never, void>(`/oauth/grants/${id}`);
  }

  async checkHealth(signal?: AbortSignal): Promise<void> {
    await httpClient.get<never, unknown>("/health", { signal });
  }
}
