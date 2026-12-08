import { isAllowedWebhookPort } from "@pingo/shared-types";
import {
  MAX_CLIENT_NAME_LENGTH,
  MAX_REDIRECT_URIS,
  MAX_URI_LENGTH,
} from "@modules/oauth/constant/oauth";
import { isAllowedRedirectUri } from "./redirect-uri";

/** What Pingo keeps of a client, however it introduced itself. */
export interface ClientMetadata {
  name: string;
  redirectUris: string[];
  clientUri: string | null;
}

export const DEFAULT_CLIENT_NAME = "MCP client";

/**
 * Whether `clientId` is the URL of a Client ID Metadata Document: https, a
 * path of its own, and written the one way a URL parser writes it (no
 * fragment, credentials or dot segments), so the id compared later is the
 * address fetched now.
 */
export function isMetadataDocumentUrl(clientId: string): boolean {
  if (clientId.length > MAX_URI_LENGTH) return false;
  let url: URL;
  try {
    url = new URL(clientId);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.href === clientId &&
    url.hash === "" &&
    url.username === "" &&
    url.password === "" &&
    url.pathname !== "/" &&
    isAllowedWebhookPort(url)
  );
}

const httpsUrl = (value: unknown): string | null => {
  if (typeof value !== "string" || value.length > MAX_URI_LENGTH) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
};

/** A name a stranger chose, as plain text of one line. */
const cleanName = (value: unknown): string => {
  if (typeof value !== "string") return DEFAULT_CLIENT_NAME;
  const name = value
    // eslint-disable-next-line no-control-regex
    .replace(/[\p{Cc}\u200b-\u200f\u202a-\u202e\u2066-\u2069]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_CLIENT_NAME_LENGTH);
  return name === "" ? DEFAULT_CLIENT_NAME : name;
};

/** The fields of RFC 7591 §2 this server reads; the rest is ignored. */
interface RawClientMetadata {
  redirect_uris?: unknown;
  token_endpoint_auth_method?: unknown;
  grant_types?: unknown;
  response_types?: unknown;
  client_name?: unknown;
  client_uri?: unknown;
}

export type ClientMetadataRefusal =
  "invalid_redirect_uri" | "invalid_client_metadata";

/**
 * Reads the metadata a client sent (RFC 7591 §2), by registration or in its
 * own document. Only a public client that uses the authorization code is
 * accepted: no secret, no implicit grant. Returns why it was refused.
 */
export function readClientMetadata(
  raw: unknown,
): ClientMetadata | ClientMetadataRefusal {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return "invalid_client_metadata";
  }
  const data = raw as RawClientMetadata;

  const redirectUris = data.redirect_uris;
  if (
    !Array.isArray(redirectUris) ||
    redirectUris.length === 0 ||
    redirectUris.length > MAX_REDIRECT_URIS ||
    !redirectUris.every(
      (uri): uri is string =>
        typeof uri === "string" && isAllowedRedirectUri(uri),
    )
  ) {
    return "invalid_redirect_uri";
  }

  const method = data.token_endpoint_auth_method;
  if (method !== undefined && method !== "none") {
    return "invalid_client_metadata";
  }
  if ("client_secret" in data) return "invalid_client_metadata";

  const grantTypes = data.grant_types;
  if (
    grantTypes !== undefined &&
    !(
      Array.isArray(grantTypes) &&
      grantTypes.includes("authorization_code") &&
      grantTypes.every(
        (type) => type === "authorization_code" || type === "refresh_token",
      )
    )
  ) {
    return "invalid_client_metadata";
  }
  const responseTypes = data.response_types;
  if (
    responseTypes !== undefined &&
    !(Array.isArray(responseTypes) && responseTypes.every((t) => t === "code"))
  ) {
    return "invalid_client_metadata";
  }

  return {
    name: cleanName(data.client_name),
    redirectUris: [...new Set(redirectUris)],
    clientUri: httpsUrl(data.client_uri),
  };
}
