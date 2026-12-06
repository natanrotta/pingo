import { AppError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { EmailConnection } from "@modules/email-marketing/domain/entity/email-connection.entity";
import type {
  IEmailCampaignProvider,
  ProviderAccount,
  ProviderDomain,
} from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import { sendingDomainFor } from "@modules/email-marketing/domain/value-object/sending-domain";
import {
  emailDomainNotVerified,
  emailKeyUnreadable,
  emailNotConnected,
} from "./email-errors";

const isKeyRefusal = (error: unknown): boolean =>
  error instanceof AppError &&
  error.code === ErrorCodes.EMAIL_PROVIDER_KEY_INVALID;

/** Runs a call with the stored key; when MillionSend refuses the key, the
 *  connection becomes INVALID before the error goes on. */
export async function markInvalidOnRefusal<T>(
  connections: IEmailConnectionsRepository,
  accountId: string,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isKeyRefusal(error)) {
      await connections.recordCheck(accountId, { status: "INVALID" });
    }
    throw error;
  }
}

/** The account's connection and its key: 409 when there is none, and a 503
 *  `EMAIL_CONNECTION_KEY_UNREADABLE` when the key does not open here. That is
 *  Pingo's own fault (the cipher's key changed), so the connection is left
 *  as it is: only MillionSend refusing the key (a 401) makes it INVALID. */
export async function openConnection(
  connections: IEmailConnectionsRepository,
  accountId: string,
): Promise<{ connection: EmailConnection; apiKey: string }> {
  const found = await connections.findWithKey(accountId);
  if (!found) throw emailNotConnected();
  if (found.apiKey === null) throw emailKeyUnreadable();
  return { connection: found.connection, apiKey: found.apiKey };
}

/** What the key can do, and the domain that sends as `fromEmail`: 422 with
 *  the domains that can when it is none of them. */
export async function checkSender(
  provider: IEmailCampaignProvider,
  apiKey: string,
  fromEmail: string,
): Promise<{ account: ProviderAccount; domain: ProviderDomain }> {
  const account = await provider.checkAccount(apiKey);
  const domain = sendingDomainFor(fromEmail, account.domains);
  if (!domain) {
    throw emailDomainNotVerified(
      account.domains
        .filter((candidate) => candidate.canSendCampaigns)
        .map((candidate) => candidate.name),
    );
  }
  return { account, domain };
}
