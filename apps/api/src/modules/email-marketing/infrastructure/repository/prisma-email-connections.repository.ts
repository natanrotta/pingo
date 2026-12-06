import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import {
  Prisma,
  type millionsend_connector_auth as ConnectionRow,
} from "@generated/prisma/client";
import {
  EmailConnection,
  type EmailDeliverabilityAlert,
} from "@modules/email-marketing/domain/entity/email-connection.entity";
import type {
  EmailConnectionCheck,
  EmailSenderChanges,
  EmailWebhookReceiver,
  EmailWebhookRegistration,
  IEmailConnectionsRepository,
  SaveEmailConnectionData,
} from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";

/** The seal of a key opens only for its own account. */
const keyContext = (accountId: string): string => `millionsend:${accountId}`;
/** And the webhook's secret, under a context of its own. */
const webhookContext = (accountId: string): string =>
  `millionsend-webhook:${accountId}`;

const ALERT_KINDS = new Set(["warning", "paused"]);

/** The stored alert, as the webhook wrote it; anything else is none. */
const alertOf = (value: unknown): EmailDeliverabilityAlert | null => {
  if (!value || typeof value !== "object") return null;
  const alert = value as Record<string, unknown>;
  if (!ALERT_KINDS.has(alert["kind"] as string)) return null;
  const numberOrNull = (field: unknown): number | null =>
    typeof field === "number" ? field : null;
  return {
    kind: alert["kind"] as EmailDeliverabilityAlert["kind"],
    metric: typeof alert["metric"] === "string" ? alert["metric"] : "unknown",
    rate: numberOrNull(alert["rate"]),
    limit: numberOrNull(alert["limit"]),
  };
};

/** The user's limit never goes above the plan's quota: lowered in the same
 *  transaction as the write that took the row (and its lock). */
async function clampDailyLimit(
  tx: Prisma.TransactionClient,
  row: ConnectionRow,
): Promise<ConnectionRow> {
  if (row.daily_limit <= row.plan_daily_limit) return row;
  return tx.millionsend_connector_auth.update({
    where: { id: row.id },
    data: { daily_limit: row.plan_daily_limit },
  });
}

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
      planDailyLimit: row.plan_daily_limit,
      status: row.status,
      pausedReason: row.paused_reason,
      quotaResetsAt: row.quota_resets_at,
      webhookId: row.webhook_id,
      webhookRegisteredAt: row.webhook_registered_at,
      webhookError: row.webhook_error,
      lastEventAt: row.last_event_at,
      deliverabilityAlert: alertOf(row.deliverability_alert),
      deliverabilityAlertAt: row.deliverability_alert_at,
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
      plan_daily_limit: data.planDailyLimit,
      status: "ACTIVE" as const,
      paused_reason: null,
      quota_resets_at: null,
      send_retry_at: null,
      // A new key may be another team: its alerts are not this one's.
      deliverability_alert: Prisma.DbNull,
      deliverability_alert_at: null,
      // A late `deliverability.paused` from before this save pauses nothing.
      resumed_at: new Date(),
    };
    try {
      const row = await prisma.$transaction(async (tx) =>
        clampDailyLimit(
          tx,
          await tx.millionsend_connector_auth.upsert({
            where: { account_id: accountId },
            // A new connection sends the plan's quota a day.
            create: {
              account_id: accountId,
              ...fields,
              daily_limit: data.planDailyLimit,
            },
            update: fields,
          }),
        ),
      );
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
      const row = await prisma.$transaction(async (tx) =>
        clampDailyLimit(
          tx,
          await tx.millionsend_connector_auth.update({
            where: { account_id: accountId },
            data: {
              from_name: changes.fromName,
              from_email: changes.fromEmail,
              reply_to: changes.replyTo,
              domain: changes.domain,
              provider_domain_id: changes.providerDomainId,
              daily_limit: changes.dailyLimit,
              ...(changes.domain ? { domain_verified_at: new Date() } : {}),
            },
          }),
        ),
      );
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
      const row = await prisma.$transaction(async (tx) =>
        clampDailyLimit(
          tx,
          await tx.millionsend_connector_auth.update({
            where: { account_id: accountId },
            data: {
              status: check.status,
              ...(check.status === "ACTIVE"
                ? {
                    paused_reason: null,
                    quota_resets_at: null,
                    send_retry_at: null,
                    // MillionSend says it can send now: a `deliverability.paused`
                    // dated before this check is stale and pauses nothing.
                    resumed_at: new Date(),
                  }
                : {}),
              plan_daily_limit: check.planDailyLimit,
              ...(check.domainVerified === undefined
                ? {}
                : {
                    domain_verified_at: check.domainVerified
                      ? new Date()
                      : null,
                  }),
            },
          }),
        ),
      );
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

  async recordWebhook(
    accountId: string,
    registration: EmailWebhookRegistration,
  ): Promise<EmailConnection | null> {
    const data =
      "problem" in registration
        ? // The webhook there may be, and its secret, stay: its events
          // still arrive.
          { webhook_error: registration.problem }
        : {
            webhook_id: registration.id,
            webhook_secret_encrypted: this.cipher.seal(
              webhookContext(accountId),
              registration.secret,
            ),
            webhook_registered_at: registration.at,
            webhook_error: null,
          };
    try {
      const row = await prisma.millionsend_connector_auth.update({
        where: { account_id: accountId },
        data,
      });
      return this.toEntity(row);
    } catch (error) {
      if (isNotFound(error)) return null;
      throw mapPrismaError(error);
    }
  }

  async findWebhookReceiverInternal(
    connectionId: string,
  ): Promise<EmailWebhookReceiver | null> {
    try {
      const row = await prisma.millionsend_connector_auth.findUnique({
        where: { id: connectionId },
        select: { account_id: true, webhook_secret_encrypted: true },
      });
      if (!row) return null;
      return {
        accountId: row.account_id,
        secret: row.webhook_secret_encrypted
          ? this.cipher.open(
              webhookContext(row.account_id),
              row.webhook_secret_encrypted,
            )
          : null,
      };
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
