/** An API token pasted into the URL by mistake. */
const API_TOKEN = /pgo_[A-Za-z0-9]+/g;

/** The signed token of a public unsubscribe link: whoever holds it can
 *  unsubscribe that recipient, so it never reaches a log. */
const UNSUBSCRIBE_TOKEN = /(\/email\/unsubscribe\/)[^/]+/g;

/**
 * A URL that is safe to log or report: without the query string, which can
 * carry personal data or a token, without any API token in the path, and
 * without the token of an unsubscribe link.
 */
export const pathOnly = (url: string): string =>
  (url.split("?")[0] ?? "")
    .replace(API_TOKEN, "[REDACTED]")
    .replace(UNSUBSCRIBE_TOKEN, "$1[REDACTED]");
