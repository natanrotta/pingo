import { randomUUID } from "node:crypto";
import {
  OAuthClient,
  type OAuthClientProps,
} from "@modules/oauth/domain/entity/oauth-client.entity";
import type { IOAuthClientsRepository } from "@modules/oauth/domain/repository/oauth-clients-repository.interface";
import type { ClientMetadata } from "@modules/oauth/domain/value-object/client-metadata";

/** In-memory clients for specs. `used` marks the ones a grant points at. */
export class InMemoryOAuthClientsRepository implements IOAuthClientsRepository {
  readonly rows = new Map<string, OAuthClientProps>();
  readonly used = new Set<string>();

  private save(props: OAuthClientProps): OAuthClient {
    this.rows.set(props.clientId, props);
    return new OAuthClient(props);
  }

  async findByClientId(clientId: string): Promise<OAuthClient | null> {
    const row = this.rows.get(clientId);
    return row ? new OAuthClient(row) : null;
  }

  async createRegistered(
    clientId: string,
    metadata: ClientMetadata,
  ): Promise<OAuthClient> {
    return this.save({
      id: randomUUID(),
      clientId,
      kind: "registered",
      ...metadata,
      updatedAt: new Date(),
    });
  }

  async saveMetadataDocument(
    clientId: string,
    metadata: ClientMetadata,
    readAt: Date,
  ): Promise<OAuthClient> {
    return this.save({
      id: this.rows.get(clientId)?.id ?? randomUUID(),
      clientId,
      kind: "metadata_document",
      ...metadata,
      updatedAt: readAt,
    });
  }

  async deleteUnused(before: Date): Promise<void> {
    for (const [clientId, row] of this.rows) {
      if (row.updatedAt < before && !this.used.has(row.id)) {
        this.rows.delete(clientId);
      }
    }
  }
}
