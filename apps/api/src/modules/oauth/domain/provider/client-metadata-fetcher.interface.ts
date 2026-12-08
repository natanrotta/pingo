/**
 * Reads a Client ID Metadata Document from the URL a stranger gave. The
 * adapter owns every limit of that call: where it may connect, how long it
 * waits and how much it reads.
 */
export interface IClientMetadataFetcher {
  /** The parsed JSON of the document, or null whenever it cannot be had: a
   *  refused address, an error, a redirect, too much data, not JSON. */
  fetch(url: string): Promise<unknown>;
}
