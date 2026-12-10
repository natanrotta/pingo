import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { OAuthClient } from "@modules/oauth/domain/entity/oauth-client.entity";
import type { IClientMetadataFetcher } from "@modules/oauth/domain/provider/client-metadata-fetcher.interface";
import type { IOAuthClientsRepository } from "@modules/oauth/domain/repository/oauth-clients-repository.interface";
import {
  isMetadataDocumentUrl,
  readClientMetadata,
} from "@modules/oauth/domain/value-object/client-metadata";

/**
 * Who a `client_id` is. One that is an https URL is a Client ID Metadata
 * Document: it is read from that URL, kept for an hour, and read again after
 * that, so a redirect URI the client withdrew stops working. Any other id is
 * one this server gave out by registration.
 */
@injectable()
export class OAuthClientResolver {
  constructor(
    @inject(DI_TOKENS.OAuthClientsRepository)
    private readonly clients: IOAuthClientsRepository,
    @inject(DI_TOKENS.ClientMetadataFetcher)
    private readonly fetcher: IClientMetadataFetcher,
  ) {}

  async resolve(clientId: string): Promise<OAuthClient | null> {
    const known = await this.clients.findByClientId(clientId);
    if (!isMetadataDocumentUrl(clientId)) {
      return known?.kind === "registered" ? known : null;
    }
    const now = new Date();
    if (known?.kind === "metadata_document" && known.isFresh(now)) {
      return known;
    }
    // A stale copy is never used in place of a document that cannot be read.
    const document = await this.fetcher.fetch(clientId);
    if (
      typeof document !== "object" ||
      document === null ||
      // The document must name the URL it was read from, or anyone could
      // point an id at someone else's document.
      (document as { client_id?: unknown }).client_id !== clientId
    ) {
      return null;
    }
    const metadata = readClientMetadata(document);
    if (typeof metadata === "string") return null;
    return this.clients.saveMetadataDocument(clientId, metadata, now);
  }
}
