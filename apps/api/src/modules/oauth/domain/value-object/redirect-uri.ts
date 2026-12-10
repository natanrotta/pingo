import { MAX_URI_LENGTH } from "@modules/oauth/constant/oauth";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const parse = (uri: string): URL | null => {
  if (uri.length === 0 || uri.length > MAX_URI_LENGTH) return null;
  try {
    return new URL(uri);
  } catch {
    return null;
  }
};

const isLoopback = (url: URL): boolean =>
  url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname);

/**
 * Whether a client may register `uri` as a redirect URI: https, or http on the
 * loopback interface (a native client's own listener). Nothing else: the
 * dashboard sends the browser there, so a `javascript:` or a custom scheme
 * would run in the user's session or open another app.
 */
export function isAllowedRedirectUri(uri: string): boolean {
  const url = parse(uri);
  if (!url || url.hash !== "" || url.username !== "" || url.password !== "") {
    return false;
  }
  return url.protocol === "https:" || isLoopback(url);
}

/**
 * Whether the redirect URI of a request is one the client registered. The
 * match is exact, character by character. The one exception is RFC 8252 §7.3:
 * a native client listens on a port the system picks, so a loopback URI
 * matches a registered loopback URI whatever the port.
 */
export function matchesRedirectUri(
  requested: string,
  registered: readonly string[],
): boolean {
  if (registered.includes(requested)) return true;
  const url = parse(requested);
  if (!url || !isLoopback(url)) return false;
  return registered.some((candidate) => {
    const known = parse(candidate);
    return (
      known !== null &&
      isLoopback(known) &&
      known.hostname === url.hostname &&
      known.pathname === url.pathname &&
      known.search === url.search &&
      url.hash === ""
    );
  });
}

/** The host the user is sent back to, as the consent screen shows it. */
export const redirectHost = (uri: string): string => parse(uri)?.host ?? "";
