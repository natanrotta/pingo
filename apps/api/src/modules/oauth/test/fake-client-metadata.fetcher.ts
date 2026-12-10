import type { IClientMetadataFetcher } from "@modules/oauth/domain/provider/client-metadata-fetcher.interface";

/** Serves the documents a spec put in `documents`; any other URL cannot be
 *  read, like one the real fetcher refuses. */
export class FakeClientMetadataFetcher implements IClientMetadataFetcher {
  readonly documents = new Map<string, unknown>();
  readonly fetched: string[] = [];

  async fetch(url: string): Promise<unknown> {
    this.fetched.push(url);
    return this.documents.get(url) ?? null;
  }
}
