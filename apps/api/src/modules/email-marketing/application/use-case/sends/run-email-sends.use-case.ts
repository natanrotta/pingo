import { performance } from "node:perf_hooks";
import { inject, injectable } from "tsyringe";
import {
  emailCampaignSlug,
  renderEmailTemplate,
  type EmailCampaignPauseReason,
  type EmailSkipReason,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import {
  sendFailureOf,
  type SendFailure,
} from "@modules/email-marketing/application/service/send-failure.service";
import type { IEmailAudience } from "@modules/email-marketing/domain/provider/email-audience.interface";
import type { IEmailCampaignProvider } from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";
import type { IEmailUnsubscribeLinks } from "@modules/email-marketing/domain/provider/email-unsubscribe-links.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import type {
  IEmailSendsRepository,
  SendCandidate,
  SendingCampaign,
} from "@modules/email-marketing/domain/repository/email-sends-repository.interface";
import {
  nextUtcDay,
  utcDayStart,
} from "@modules/email-marketing/domain/value-object/email-schedule";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** E-mails one account sends in a round (a minute): far below MillionSend's
 *  600 requests a minute. */
export const SENDS_PER_ROUND = 50;
/** Accounts served in a round, the one served longest ago first. */
export const ACCOUNTS_PER_ROUND = 20;
/** No MillionSend call of an account (its usage included) starts after this
 *  much of its turn; each call has the provider's 15 s timeout. */
export const ACCOUNT_BUDGET_MS = 30_000;
/** No account starts after this much of the round (a round a minute). */
export const ROUND_BUDGET_MS = 45_000;
/** The account's lease: its budget, one more call and plenty to spare. A
 *  dead process's lease runs out by itself. */
export const LEASE_MS = 120_000;
/** MillionSend did not answer: the account waits this long. */
export const OUTAGE_BACKOFF_MS = 5 * 60_000;

export interface EmailSendsRound {
  accounts: number;
  sent: number;
  skipped: number;
}

interface AccountRound {
  sent: number;
  skipped: number;
}

const NOTHING: AccountRound = { sent: 0, skipped: 0 };

/**
 * One round of the `email-sends` loop. Campaigns of an account that lost its
 * connection are paused; then each account that can send now (the one
 * served longest ago first, so an account out of quota never holds a turn)
 * sends, under its lease (two processes never send for one account), what
 * the daily quota leaves: the limit of the connection less the larger of
 * Pingo's own count of the UTC day and MillionSend's (which counts test
 * sends and other apps). The recipients go in turns, one of each campaign,
 * so the variations of a test go out interleaved. Each one is marked SENDING
 * before it is sent with its own id as the idempotency key: a send a dead
 * process or an outage left in flight goes again with the same key and
 * MillionSend answers the first one. Scheduled campaigns are started by
 * their own loop (`PromoteScheduledEmailCampaignsUseCase`).
 */
@injectable()
export class RunEmailSendsUseCase {
  constructor(
    @inject(DI_TOKENS.EmailSendsRepository)
    private readonly sends: IEmailSendsRepository,
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
    @inject(DI_TOKENS.EmailCampaignProvider)
    private readonly provider: IEmailCampaignProvider,
    @inject(DI_TOKENS.EmailAudience)
    private readonly audience: IEmailAudience,
    @inject(DI_TOKENS.EmailUnsubscribeLinks)
    private readonly links: IEmailUnsubscribeLinks,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(): Promise<EmailSendsRound> {
    const roundEnd = performance.now() + ROUND_BUDGET_MS;
    for (const stranded of await this.sends.accountsStrandedInternal(
      ACCOUNTS_PER_ROUND,
    )) {
      await this.pause(stranded.accountId, stranded.reason);
    }
    const now = new Date();
    const accounts = await this.sends.accountsReadyInternal(
      now,
      utcDayStart(now),
      ACCOUNTS_PER_ROUND,
    );
    const round: EmailSendsRound = { accounts: 0, sent: 0, skipped: 0 };
    for (const accountId of accounts) {
      if (performance.now() > roundEnd) break;
      const deadline = Math.min(
        performance.now() + ACCOUNT_BUDGET_MS,
        roundEnd,
      );
      try {
        const leased = await this.sends.withAccountLeaseInternal(
          accountId,
          LEASE_MS,
          () => this.sendFor(accountId, deadline),
        );
        if (leased.acquired) {
          round.accounts++;
          round.sent += leased.value.sent;
          round.skipped += leased.value.skipped;
        }
      } catch (error) {
        this.logger.error(
          {
            accountId,
            error: error instanceof Error ? error.name : "unknown",
          },
          "the e-mails of an account were not sent this round",
        );
      }
    }
    return round;
  }

  private async sendFor(
    accountId: string,
    deadline: number,
  ): Promise<AccountRound> {
    await this.sends.completeFinishedInternal(accountId, new Date());
    // Defense in depth (the env refuses such a URL outside local/test): an
    // e-mail never goes with an unsubscribe link no mailbox can open.
    if (!this.links.usable) {
      this.logger.error(
        { accountId },
        "API_PUBLIC_URL is not a public https URL: e-mails are not sent",
      );
      return this.pause(accountId, "unsubscribe_link_unusable");
    }
    const found = await this.connections.findWithKeyInternal(accountId);
    if (!found) return this.pause(accountId, "disconnected");
    const { connection, apiKey } = found;
    if (connection.status === "INVALID") {
      return this.pause(accountId, "connection_invalid");
    }
    if (connection.status === "PAUSED") {
      return this.pause(accountId, "connection_paused");
    }
    if (apiKey === null) {
      this.logger.error({ accountId }, "the MillionSend key does not open");
      return this.pause(accountId, "key_unreadable");
    }

    const pingoSent = await this.sends.countSentSinceInternal(
      accountId,
      utcDayStart(new Date()),
    );
    // Pingo's own count already spends the day: MillionSend is not asked.
    if (pingoSent >= connection.dailyLimit) return NOTHING;
    let providerSent: number;
    try {
      providerSent = (await this.provider.usage(apiKey)).sentToday;
    } catch (error) {
      await this.onFailure(accountId, sendFailureOf(error));
      return NOTHING;
    }
    const size = Math.min(
      SENDS_PER_ROUND,
      connection.dailyLimit - Math.max(pingoSent, providerSent),
    );
    if (size <= 0) return NOTHING;

    const campaigns = new Map(
      (await this.sends.sendingCampaignsInternal(accountId)).map((c) => [
        c.id,
        c,
      ]),
    );
    const batch = await this.sends.claimableInternal(accountId, size);
    if (batch.length === 0) return NOTHING;
    const contactIds = [...new Set(batch.map((r) => r.contactId))];
    const contacts = new Map(
      (
        await this.audience.find(accountId, { contactIds }, contactIds.length)
      ).map((c) => [c.id, c]),
    );

    const result = { sent: 0, skipped: 0 };
    for (const recipient of batch) {
      if (performance.now() > deadline) break;
      const campaign = campaigns.get(recipient.campaignId);
      if (!campaign) continue;
      const contact = contacts.get(recipient.contactId);
      const skip: EmailSkipReason | null = !contact
        ? "contact_deleted"
        : !contact.email
          ? "no_email"
          : contact.emailUnsubscribed
            ? "unsubscribed"
            : null;
      if (skip || !contact?.email) {
        await this.sends.settleInternal(accountId, recipient.id, {
          status: "SKIPPED",
          error: skip ?? "no_email",
        });
        result.skipped++;
        continue;
      }
      if (!(await this.sends.markSendingInternal(accountId, recipient.id))) {
        continue;
      }
      const outcome = await this.sendOne(
        accountId,
        apiKey,
        connection,
        campaign,
        recipient,
        { name: contact.name, email: contact.email },
      );
      if (outcome === "sent") {
        result.sent++;
        continue;
      }
      if (await this.onFailure(accountId, outcome, recipient.id)) break;
    }
    await this.sends.completeFinishedInternal(accountId, new Date());
    return result;
  }

  private async sendOne(
    accountId: string,
    apiKey: string,
    connection: { fromName: string; fromEmail: string; replyTo: string | null },
    campaign: SendingCampaign,
    recipient: SendCandidate,
    contact: { name: string; email: string },
  ): Promise<"sent" | SendFailure> {
    const unsubscribeUrl = this.links.urlFor(recipient.id);
    // The contact's name is the person's own data: only the renderer, which
    // escapes it, puts it in the e-mail.
    const rendered = renderEmailTemplate(
      campaign.copy,
      contact,
      emailCampaignSlug(campaign.name),
      { unsubscribeUrl },
    );
    try {
      const { id } = await this.provider.send(apiKey, {
        fromName: connection.fromName,
        fromEmail: connection.fromEmail,
        to: contact.email,
        replyTo: connection.replyTo,
        subject: rendered.subject,
        html: rendered.html,
        tags: { pingo_campaign: campaign.id, pingo_recipient: recipient.id },
        idempotencyKey: recipient.id,
        unsubscribeUrl,
      });
      await this.sends.settleInternal(accountId, recipient.id, {
        status: "SENT",
        providerEmailId: id,
        email: contact.email,
        at: new Date(),
      });
      return "sent";
    } catch (error) {
      return sendFailureOf(error);
    }
  }

  /**
   * Applies a failure of the account's usage or of one send (`recipientId`).
   * True when the account sends nothing more this round.
   */
  private async onFailure(
    accountId: string,
    failure: SendFailure,
    recipientId?: string,
  ): Promise<boolean> {
    const settle = (
      settlement: Parameters<IEmailSendsRepository["settleInternal"]>[2],
    ) =>
      recipientId
        ? this.sends.settleInternal(accountId, recipientId, settlement)
        : Promise.resolve();
    this.logger.warn(
      { accountId, recipientId, outcome: failure.kind },
      "MillionSend did not send",
    );
    switch (failure.kind) {
      case "suppressed":
        await settle({
          status: "SUPPRESSED",
          error: "all_recipients_suppressed",
        });
        return false;
      case "rejected":
        await settle({ status: "FAILED", error: failure.reason });
        return false;
      case "unavailable":
        // It may have left: SENDING, to go again with the same key once the
        // account's back-off ends. An outage spends no attempt.
        if (recipientId) {
          await this.sends.leaveInFlightInternal(accountId, recipientId);
        }
        await this.connections.backOffInternal(
          accountId,
          new Date(Date.now() + OUTAGE_BACKOFF_MS),
        );
        return true;
      case "rate_limited":
        await settle({ status: "QUEUED" });
        return true;
      case "quota_exhausted":
        await settle({ status: "QUEUED" });
        // The day of the 429 itself, not of the round's start.
        await this.connections.pauseQuotaInternal(
          accountId,
          nextUtcDay(new Date()),
        );
        return true;
      case "key_invalid":
        await settle({ status: "QUEUED" });
        await this.connections.markRefusedInternal(accountId, "INVALID", null);
        await this.pause(accountId, "connection_invalid");
        return true;
      case "account_paused":
        await settle({ status: "QUEUED" });
        await this.connections.markRefusedInternal(
          accountId,
          "PAUSED",
          failure.reason,
        );
        await this.pause(accountId, "connection_paused");
        return true;
    }
  }

  private async pause(
    accountId: string,
    reason: EmailCampaignPauseReason,
  ): Promise<AccountRound> {
    const paused = await this.sends.pauseSendingInternal(accountId, reason);
    if (paused > 0) {
      this.logger.warn({ accountId, paused, reason }, "campaigns paused");
    }
    return NOTHING;
  }
}
