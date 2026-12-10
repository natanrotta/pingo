import type { OAuthAuthorizationParams } from "@/modules/account/domain/entities/OAuth";

const PARAM_NAMES = [
  "response_type",
  "client_id",
  "redirect_uri",
  "state",
  "code_challenge",
  "code_challenge_method",
  "resource",
  "scope",
] as const satisfies readonly (keyof OAuthAuthorizationParams)[];

/**
 * The authorization request the consent screen got in its URL, unchanged: the
 * API checks every value again, so nothing is interpreted here.
 */
export function readAuthorizationParams(
  search: URLSearchParams,
): OAuthAuthorizationParams {
  const params: OAuthAuthorizationParams = {};
  for (const name of PARAM_NAMES) {
    const value = search.get(name);
    if (value !== null) params[name] = value;
  }
  return params;
}

/** A stable key of the request, for the query cache. */
export function authorizationRequestKey(
  params: OAuthAuthorizationParams,
): string {
  return PARAM_NAMES.map((name) => params[name] ?? "").join("\n");
}

/**
 * The API only ever answers an https or a loopback http address. Checked again
 * before the browser leaves: nothing else may be navigated to (`javascript:`).
 */
export function isSafeRedirect(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}
