import type { ApiTokenAgentAccess } from "./ai-actions.js";

// ------------------------------------------------------------------
// Account — API tokens (`pgo_…`), for `/api/v1` and `/api/mcp`. A token only
// authenticates: what an agent may do is the agent's policy.
// ------------------------------------------------------------------

/** Who a send may reach: `anyone`, or only `known` people, who already wrote
 *  to the device. No token carries it any more; the send use cases still take it. */
export const API_TOKEN_RECIPIENT_RULES = ["anyone", "known"] as const;

export type ApiTokenRecipientRule = (typeof API_TOKEN_RECIPIENT_RULES)[number];

/** `GET /account/api-tokens` item. Never carries the secret. */
export interface ApiTokenDTO {
  id: string;
  name: string;
  /** `all`: every agent of the account, the ones created later too. */
  agentAccess: ApiTokenAgentAccess;
  /** The agents it may connect as, when `selected`. */
  agentIds: string[];
  /** Display-safe fragment (`pgo_abcd…wxyz`) — never the secret. */
  prefix: string;
  createdAt: string;
  /** Refreshed on a cache miss only, so it lags by up to the cache TTL. */
  lastUsedAt: string | null;
}

/** `POST /account/api-tokens` body. */
export interface CreateApiTokenRequestDTO {
  name: string;
  agentAccess: ApiTokenAgentAccess;
  agentIds?: string[];
}

/** `POST /account/api-tokens` 201 — the only time the clear token exists
 *  outside its hash. */
export interface CreateApiTokenResponseDTO {
  token: string;
  apiToken: ApiTokenDTO;
}
