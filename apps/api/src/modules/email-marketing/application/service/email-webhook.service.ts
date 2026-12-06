import { randomBytes } from "node:crypto";
import {
  EMAIL_WEBHOOK_EVENTS,
  type EmailProviderRejectedDetails,
  type EmailWebhookProblem,
} from "@pingo/shared-types";
import { AppError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { EmailConnection } from "@modules/email-marketing/domain/entity/email-connection.entity";
import type { IEmailCampaignProvider } from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";
import type { IEmailWebhookEndpoint } from "@modules/email-marketing/domain/provider/email-webhook-endpoint.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { emailWebhookUrlUnusable } from "./email-errors";

/** Bytes of a new signing secret (MillionSend takes 24–64). */
const SECRET_BYTES = 32;

/** A new `whsec_` secret: Pingo's own, so the user never copies one. */
export const newWebhookSecret = (): string =>
  `whsec_${randomBytes(SECRET_BYTES).toString("base64")}`;

/** The connection's DTO, with the URL MillionSend delivers to. */
export const connectionDTO = (
  connection: EmailConnection,
  endpoint: IEmailWebhookEndpoint,
) => connection.toDTO(endpoint.urlFor(connection.id));

/** Deletes the webhook at MillionSend with the first key that can (a key
 *  being replaced may already be revoked); one already gone counts.
 *  Best effort: a webhook left behind only gets 401s from Pingo, and is
 *  logged by its id (never a key or a secret). */
export async function deleteWebhookQuietly(
  provider: IEmailCampaignProvider,
  apiKeys: (string | null)[],
  webhookId: string,
  logger?: ILoggerProvider,
  accountId?: string,
): Promise<void> {
  let failure: unknown = null;
  for (const apiKey of apiKeys) {
    if (!apiKey) continue;
    try {
      await provider.deleteWebhook(apiKey, webhookId);
      return;
    } catch (error) {
      failure = error;
    }
  }
  if (failure !== null) {
    logger?.warn(
      {
        accountId,
        webhookId,
        action: "email_webhook_left_behind",
        error: failure instanceof AppError ? failure.code : "unknown",
      },
      "MillionSend webhook could not be deleted",
    );
  }
}

const problemOf = (error: unknown): string | null => {
  if (!(error instanceof AppError)) return null;
  const problem = (code: EmailWebhookProblem, reason?: string) =>
    reason ? `${code}:${reason}` : code;
  switch (error.code) {
    case ErrorCodes.EMAIL_PROVIDER_UNAVAILABLE:
      return problem("provider_unavailable");
    case ErrorCodes.EMAIL_PROVIDER_REJECTED:
      return problem(
        "provider_rejected",
        (error.details as EmailProviderRejectedDetails | undefined)?.reason,
      );
    case ErrorCodes.EMAIL_PROVIDER_KEY_INVALID:
      return problem("provider_rejected", "key_invalid");
    default:
      return null;
  }
};

export interface WebhookRegistrationDeps {
  provider: IEmailCampaignProvider;
  connections: IEmailConnectionsRepository;
  endpoint: IEmailWebhookEndpoint;
  logger: ILoggerProvider;
}

/**
 * Registers Pingo's webhook for the connection with a new secret of its own
 * and the events Pingo uses, records it, and only then deletes the one it
 * replaces (`connection.webhookId`, with `apiKey` or `oldKeys`), so events
 * keep arriving all along. When it cannot (no public URL, MillionSend refused
 * or did not answer), the old webhook and its secret stay and the reason is
 * recorded. The connection stays usable either way: the error is returned,
 * for a caller that should say it, and an unexpected one is thrown.
 */
export async function registerWebhook(
  { provider, connections, endpoint, logger }: WebhookRegistrationDeps,
  connection: EmailConnection,
  apiKey: string,
  now: Date,
  oldKeys: (string | null)[] = [],
): Promise<{ connection: EmailConnection | null; error: AppError | null }> {
  const { accountId } = connection;
  // Read before anything is recorded.
  const old = connection.webhookId;
  const url = endpoint.urlFor(connection.id);
  if (!url) {
    return {
      connection: await connections.recordWebhook(accountId, {
        problem: "public_url_unusable",
      }),
      error: emailWebhookUrlUnusable(),
    };
  }
  const secret = newWebhookSecret();
  let id: string;
  try {
    ({ id } = await provider.createWebhook(apiKey, {
      endpoint: url,
      events: EMAIL_WEBHOOK_EVENTS,
      signingSecret: secret,
    }));
  } catch (error) {
    const problem = problemOf(error);
    if (!problem) throw error;
    return {
      connection: await connections.recordWebhook(accountId, { problem }),
      error: error as AppError,
    };
  }

  let recorded: EmailConnection | null;
  try {
    recorded = await connections.recordWebhook(accountId, {
      id,
      secret,
      at: now,
    });
  } catch (error) {
    // Nobody could verify its events: it goes, the old one stays.
    await deleteWebhookQuietly(provider, [apiKey], id, logger, accountId);
    throw error;
  }
  logger.info(
    { accountId, webhookId: id, action: "email_webhook_registered" },
    "MillionSend webhook registered",
  );
  if (old && old !== id) {
    await deleteWebhookQuietly(
      provider,
      [apiKey, ...oldKeys],
      old,
      logger,
      accountId,
    );
  }
  return { connection: recorded, error: null };
}
