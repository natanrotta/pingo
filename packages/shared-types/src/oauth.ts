// ------------------------------------------------------------------
// OAuth — how an agent platform connects to the MCP server without a pasted
// token. Pingo is the authorization server and the MCP server the protected
// resource: the user consents on the dashboard and chooses the agent that
// connection is. Each authorization is a credential listed in "API e MCP".
// ------------------------------------------------------------------

/** How a client told Pingo who it is: `registered` by Dynamic Client
 *  Registration, or `metadata_document`, when its id is the URL of its own
 *  metadata. Neither proves who is behind the name. */
export const OAUTH_CLIENT_KINDS = ["registered", "metadata_document"] as const;

export type OAuthClientKind = (typeof OAUTH_CLIENT_KINDS)[number];

/** The only scope: the whole MCP server, as the chosen agent. */
export const OAUTH_SCOPE = "mcp";

/** The parameters of an authorization request, with the names OAuth gives
 *  them: the consent screen sends back what it got in its URL, unchanged, and
 *  the API checks every one again. */
export interface OAuthAuthorizationParamsDTO {
  response_type?: string;
  client_id?: string;
  redirect_uri?: string;
  state?: string;
  code_challenge?: string;
  code_challenge_method?: string;
  resource?: string;
  scope?: string;
}

/** Who asks. `name` is the client's own word, never verified; `redirectHost`
 *  is where the user is sent back, which Pingo did check against the client. */
export interface OAuthClientSummaryDTO {
  name: string;
  kind: OAuthClientKind;
  /** The client's site, when it gave one. */
  uri: string | null;
  redirectHost: string;
}

export interface OAuthConsentAgentDTO {
  id: string;
  key: string;
  name: string;
  color: number;
  active: boolean;
}

/** `POST /oauth/consent/preview` body. */
export interface OAuthConsentPreviewRequestDTO {
  params: OAuthAuthorizationParamsDTO;
}

/** `POST /oauth/consent/preview` 200: what the consent screen shows. */
export interface OAuthConsentPreviewDTO {
  client: OAuthClientSummaryDTO;
  /** The MCP URL the client connects to. */
  resource: string;
  agents: OAuthConsentAgentDTO[];
  /** The key in the MCP URL, when the client connects at an agent's own URL:
   *  the authorization can only be that agent. */
  requestedAgentKey: string | null;
  /** The agent of `requestedAgentKey`; null when no agent has that key. */
  lockedAgentId: string | null;
}

export const OAUTH_CONSENT_DECISIONS = ["approve", "deny"] as const;

export type OAuthConsentDecision = (typeof OAUTH_CONSENT_DECISIONS)[number];

/** `POST /oauth/consent` body. `agentId` is required to approve. */
export interface OAuthConsentDecisionRequestDTO {
  params: OAuthAuthorizationParamsDTO;
  decision: OAuthConsentDecision;
  agentId?: string;
}

/** `POST /oauth/consent` 200: where the browser goes next (the client's
 *  redirect URI, with the code or the refusal). */
export interface OAuthConsentDecisionResponseDTO {
  redirectUrl: string;
}

/** `GET /oauth/grants` item: one authorization in use. Never a secret. */
export interface OAuthGrantDTO {
  id: string;
  client: { name: string; kind: OAuthClientKind; uri: string | null };
  /** The one agent it connects as. A deleted or turned-off agent refuses every
   *  call, and the authorization stays listed so it can be revoked. */
  agent: {
    id: string;
    name: string;
    color: number;
    active: boolean;
    deleted: boolean;
  };
  createdAt: string;
  /** Stamped at most once a minute. */
  lastUsedAt: string | null;
}
