import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import {
  Prisma,
  type millionsend_connector_auth as ConnectionRow,
} from "@generated/prisma/client";
import { EmailConnection } from "@modules/email-marketing/domain/entity/email-connection.entity";
import type {
  EmailConnectionCheck,
  EmailSenderChanges,
  IEmailConnectionsRepository,
  SaveEmailConnectionData,
} from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";

/** The seal of a key opens only for its own account. */
const keyContext = (accountId: string): string => `millionsend:${accountId}`;

const isNotFound = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === "P2025";

@injectable()
export class PrismaEmailConnectionsRepository implements IEmailConnectionsRepository {
  constructor(
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
  ) {}

  private toEntity(row: ConnectionRow): EmailConnection {
    return new EmailConnection({
      id: row.id,
      accountId: row.account_id,
      apiKeyLast4: row.api_key_last4,
      fromName: row.from_name,
      fromEmail: row.from_email,
      replyTo: row.reply_to,
      domain: row.domain,
      providerDomainId: row.provider_domain_id,
      domainVerifiedAt: row.domain_verified_at,
      dailyLimit: row.daily_limit,
      status: row.status,
      pausedReason: row.paused_reason,
      quotaResetsAt: row.quota_resets_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  async find(accountId: string): Promise<EmailConnection | null> {
    try {
      const row = await prisma.millionsend_connector_auth.findUnique({
        where: { account_id: accountId },
      });
      return row ? this.toEntity(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findWithKey(
    accountId: string,
  ): Promise<{ connection: EmailConnection; apiKey: string | null } | null> {
    try {
      const row = await prisma.millionsend_connector_auth.findUnique({
        where: { account_id: accountId },
      });
      if (!row) return null;
      return {
        connection: this.toEntity(row),
        apiKey: this.cipher.open(keyContext(accountId), row.api_key_encrypted),
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async save(
    accountId: string,
    data: SaveEmailConnectionData,
  ): Promise<EmailConnection> {
    const fields = {
      api_key_encrypted: this.cipher.seal(keyContext(accountId), data.apiKey),
      api_key_last4: data.apiKey.slice(-4),
      from_name: data.fromName,
      from_email: data.fromEmail,
      reply_to: data.replyTo,
      domain: data.domain,
      provider_domain_id: data.providerDomainId,
      domain_verified_at: new Date(),
      daily_limit: data.dailyLimit,
      status: "ACTIVE" as const,
      paused_reason: null,
      quota_resets_at: null,
      send_retry_at: null,
    };
    try {
      const row = await prisma.millionsend_connector_auth.upsert({
        where: { account_id: accountId },
        create: { account_id: accountId, ...fields },
        update: fields,
      });
      return this.toEntity(row);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async updateSender(
    accountId: string,
    changes: EmailSenderChanges,
  ): Promise<EmailConnection | null> {
    try {
      const row = await prisma.millionsend_connector_auth.update({
        where: { account_id: accountId },
        data: {
          from_name: changes.fromName,
          from_email: changes.fromEmail,
          reply_to: changes.replyTo,
          domain: changes.domain,
          provider_domain_id: changes.providerDomainId,
          ...(changes.domain ? { domain_verified_at: new Date() } : {}),
        },
      });
      return this.toEntity(row);
    } catch (error) {
      if (isNotFound(error)) return null;
      throw mapPrismaError(error);
    }
  }

  async recordCheck(
    accountId: string,
    check: EmailConnectionCheck,
  ): Promise<EmailConnection | null> {
    try {
      const row = await prisma.millionsend_connector_auth.update({
        where: { account_id: accountId },
        data: {
          status: check.status,
          ...(check.status === "ACTIVE"
            ? {
                paused_reason: null,
                quota_resets_at: null,
                send_retry_at: null,
              }
            : {}),
          daily_limit: check.dailyLimit,
          ...(check.domainVerified === undefined
            ? {}
            : { domain_verified_at: check.domainVerified ? new Date() : null }),
        },
      });
      return this.toEntity(row);
    } catch (error) {
      if (isNotFound(error)) return null;
      throw mapPrismaError(error);
    }
  }

  async findWithKeyInternal(
    accountId: string,
  ): Promise<{ connection: EmailConnection; apiKey: string | null } | null> {
    return this.findWithKey(accountId);
  }

  async markRefusedInternal(
    accountId: string,
    status: "INVALID" | "PAUSED",
    reason: string | null,
  ): Promise<void> {
    try {
      await prisma.millionsend_connector_auth.updateMany({
        where: { account_id: accountId },
        data: { status, paused_reason: status === "PAUSED" ? reason : null },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async pauseQuotaInternal(accountId: string, until: Date): Promise<void> {
    try {
      await prisma.millionsend_connector_auth.updateMany({
        where: { account_id: accountId },
        data: { quota_resets_at: until },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async backOffInternal(accountId: string, until: Date): Promise<void> {
    try {
      await prisma.millionsend_connector_auth.updateMany({
        where: { account_id: accountId },
        data: { send_retry_at: until },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async delete(accountId: string): Promise<boolean> {
    try {
      const { count } = await prisma.millionsend_connector_auth.deleteMany({
        where: { account_id: accountId },
      });
      return count > 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
