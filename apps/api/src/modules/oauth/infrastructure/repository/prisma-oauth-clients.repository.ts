import { injectable } from "tsyringe";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type { oauth_client as PrismaOAuthClient } from "@generated/prisma/client";
import { OAuthClient } from "@modules/oauth/domain/entity/oauth-client.entity";
import type { IOAuthClientsRepository } from "@modules/oauth/domain/repository/oauth-clients-repository.interface";
import type { ClientMetadata } from "@modules/oauth/domain/value-object/client-metadata";

export const toOAuthClientKind = (
  kind: PrismaOAuthClient["kind"],
): OAuthClient["kind"] =>
  kind === "REGISTERED" ? "registered" : "metadata_document";

/** `oauth_client` has no `account_id`: a client is not a tenant's data (see
 *  the port). */
@injectable()
export class PrismaOAuthClientsRepository implements IOAuthClientsRepository {
  private toEntity(row: PrismaOAuthClient): OAuthClient {
    return new OAuthClient({
      id: row.id,
      clientId: row.client_id,
      kind: toOAuthClientKind(row.kind),
      name: row.name,
      redirectUris: row.redirect_uris,
      clientUri: row.client_uri,
      updatedAt: row.updated_at,
    });
  }

  async findByClientId(clientId: string): Promise<OAuthClient | null> {
    try {
      const row = await prisma.oauth_client.findUnique({
        where: { client_id: clientId },
      });
      return row ? this.toEntity(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async createRegistered(
    clientId: string,
    metadata: ClientMetadata,
  ): Promise<OAuthClient> {
    try {
      const row = await prisma.oauth_client.create({
        data: {
          client_id: clientId,
          kind: "REGISTERED",
          name: metadata.name,
          redirect_uris: metadata.redirectUris,
          client_uri: metadata.clientUri,
        },
      });
      return this.toEntity(row);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async saveMetadataDocument(
    clientId: string,
    metadata: ClientMetadata,
    readAt: Date,
  ): Promise<OAuthClient> {
    const data = {
      name: metadata.name,
      redirect_uris: metadata.redirectUris,
      client_uri: metadata.clientUri,
      updated_at: readAt,
    };
    try {
      const row = await prisma.oauth_client.upsert({
        where: { client_id: clientId },
        create: { client_id: clientId, kind: "METADATA_DOCUMENT", ...data },
        update: data,
      });
      return this.toEntity(row);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async deleteUnused(before: Date): Promise<void> {
    try {
      await prisma.oauth_client.deleteMany({
        where: { updated_at: { lt: before }, grants: { none: {} } },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
