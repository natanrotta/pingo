import type { McpReferenceDTO } from "@pingo/shared-types";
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

export interface AccountRepository {
  /** The account's active tokens. */
  listApiTokens(signal?: AbortSignal): Promise<ApiToken[]>;
  /** The clear token is returned exactly once. */
  createApiToken(input: CreateApiTokenInput): Promise<CreatedApiToken>;
  revokeApiToken(id: string): Promise<void>;
  /** What the consent screen shows for the request in its URL. */
  previewOAuthConsent(
    params: OAuthAuthorizationParams,
    signal?: AbortSignal,
  ): Promise<OAuthConsentPreview>;
  /** Approves or denies; the answer is where the browser goes next. */
  decideOAuthConsent(
    input: OAuthConsentDecisionInput,
  ): Promise<OAuthConsentDecisionResult>;
  /** The applications connected by OAuth, each as one agent. */
  listOAuthGrants(signal?: AbortSignal): Promise<OAuthGrant[]>;
  /** Cuts the access at once: the access and the refresh token together. */
  revokeOAuthGrant(id: string): Promise<void>;
  /** What the MCP server offers: its tools and prompts, from the server. */
  getMcpReference(signal?: AbortSignal): Promise<McpReferenceDTO>;
  /** Resolves when the API answers its public health check. */
  checkHealth(signal?: AbortSignal): Promise<void>;
}
