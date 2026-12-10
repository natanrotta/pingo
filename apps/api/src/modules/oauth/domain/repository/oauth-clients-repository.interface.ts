import type { OAuthClient } from "../entity/oauth-client.entity";
import type { ClientMetadata } from "../value-object/client-metadata";

/**
 * The clients are not a tenant's data: one registers before anyone signs in,
 * and the same client serves every account. Nothing here takes an account.
 */
export interface IOAuthClientsRepository {
  findByClientId(clientId: string): Promise<OAuthClient | null>;
  /** A client of Dynamic Client Registration, under the id made for it. */
  createRegistered(
    clientId: string,
    metadata: ClientMetadata,
  ): Promise<OAuthClient>;
  /** Keeps the copy just read of a metadata document, and when it was read. */
  saveMetadataDocument(
    clientId: string,
    metadata: ClientMetadata,
    readAt: Date,
  ): Promise<OAuthClient>;
  /** Forgets the clients last written before `before` that nobody ever
   *  authorized. */
  deleteUnused(before: Date): Promise<void>;
}
