import { injectable } from "tsyringe";
import { Agent } from "undici";
import {
  CLIENT_METADATA_MAX_BYTES,
  CLIENT_METADATA_TIMEOUT_MS,
} from "@modules/oauth/constant/oauth";
import type { IClientMetadataFetcher } from "@modules/oauth/domain/provider/client-metadata-fetcher.interface";
import { isMetadataDocumentUrl } from "@modules/oauth/domain/value-object/client-metadata";
import { assertSafeOutboundUrl, safeLookup } from "@shared/util/ssrf-guard";

/** The socket's own DNS lookup is `safeLookup`: the address checked is the
 *  address connected to (DNS rebinding). */
export const clientMetadataDispatcher = new Agent({
  connect: { lookup: safeLookup },
});

/**
 * Reads a Client ID Metadata Document.
 *
 * SSRF posture (SEC-C6): the URL comes from a request nobody authenticated.
 * Only https, on 443 or a port from 1024 up, to a host that resolves only to
 * public addresses, checked before the call and again by the socket. A
 * redirect is never followed, the wait is bounded, and the body is read up to
 * a few kilobytes and dropped beyond that. Nothing of the answer is logged or
 * returned to the caller of the API: a refusal is only ever "invalid client".
 */
@injectable()
export class HttpClientMetadataFetcher implements IClientMetadataFetcher {
  async fetch(url: string): Promise<unknown> {
    if (!isMetadataDocumentUrl(url)) return null;
    try {
      await assertSafeOutboundUrl(url);
      const response = await fetch(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(CLIENT_METADATA_TIMEOUT_MS),
        redirect: "manual",
        // Node's `fetch` is undici's: it takes its dispatcher.
        dispatcher: clientMetadataDispatcher,
      } as RequestInit);
      if (response.status !== 200 || !response.body) {
        await response.body?.cancel();
        return null;
      }
      const text = await readBounded(response.body, CLIENT_METADATA_MAX_BYTES);
      return text === null ? null : (JSON.parse(text) as unknown);
    } catch {
      return null;
    }
  }
}

/** The body as text, or null once it is longer than `maxBytes`: the rest is
 *  never read. */
async function readBounded(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<string | null> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
