import { z } from "zod";
import { OAUTH_CONSENT_DECISIONS } from "@pingo/shared-types";
import { MAX_URI_LENGTH } from "@modules/oauth/constant/oauth";

const param = z.string().max(MAX_URI_LENGTH);

/**
 * The parameters of an authorization request, as they arrive: every one is
 * optional here, because what is missing or wrong is answered in OAuth's own
 * terms (a redirect back with an error) by `AuthorizationRequestService`, not
 * by a validation error. A parameter sent twice is no string and fails.
 */
export const AuthorizationParamsSchema = z.object({
  response_type: param.optional(),
  client_id: param.optional(),
  redirect_uri: param.optional(),
  state: param.optional(),
  code_challenge: param.optional(),
  code_challenge_method: param.optional(),
  resource: param.optional(),
  scope: param.optional(),
});

export type AuthorizationParams = z.infer<typeof AuthorizationParamsSchema>;

export const ConsentPreviewDTOSchema = z
  .object({ params: AuthorizationParamsSchema })
  .strict();

export const ConsentDecisionDTOSchema = z
  .object({
    params: AuthorizationParamsSchema,
    decision: z.enum(OAUTH_CONSENT_DECISIONS),
    agentId: z.string().uuid().optional(),
  })
  .strict()
  // An approval is always for one agent.
  .refine(
    ({ decision, agentId }) => decision === "deny" || agentId !== undefined,
    { path: ["agentId"] },
  );

export type ConsentDecisionDTO = z.infer<typeof ConsentDecisionDTOSchema>;

const secret = z.string().min(1).max(512);

/** The body of `POST /oauth/token` (form-encoded), one shape per grant. There
 *  is no `client_secret`: every client is public. */
export const TokenRequestSchema = z.discriminatedUnion("grant_type", [
  z.object({
    grant_type: z.literal("authorization_code"),
    code: secret,
    client_id: param.min(1),
    code_verifier: secret,
    redirect_uri: param.optional(),
    resource: param.optional(),
  }),
  z.object({
    grant_type: z.literal("refresh_token"),
    refresh_token: secret,
    client_id: param.min(1),
    resource: param.optional(),
  }),
]);

export type TokenRequest = z.infer<typeof TokenRequestSchema>;

/** RFC 6749 §5.1. */
export interface OAuthTokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

/** RFC 7591 §3.2.1, for a public client. */
export interface OAuthClientRegistrationResponse {
  client_id: string;
  client_id_issued_at: number;
  client_name: string;
  redirect_uris: string[];
  client_uri?: string;
  token_endpoint_auth_method: "none";
  grant_types: ["authorization_code", "refresh_token"];
  response_types: ["code"];
}
