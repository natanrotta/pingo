import { performance } from "node:perf_hooks";
import { inject, injectable } from "tsyringe";
import {
  renderEmailHtml,
  renderEmailSubject,
  withUnsubscribeFooter,
  type EmailCampaignPauseReason,
  type EmailSkipReason,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import {
  sendFailureOf,
  type SendFailure,
} from "@modules/email-marketing/application/service/send-failure.service";
import type {
  AudienceContact,
  IEmailAudience,
} from "@modules/email-marketing/domain/provider/email-audience.interface";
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

/** A failure that stops only its recipient. */
const CONTINUE = Symbol("continue");

/** E-mails an account sends in one job: far below MillionSend's 600
 *  requests a minute. */
export const SENDS_PER_TURN = 50;
/** No MillionSend call (its usage included) starts after this much of the
 *  turn; each call has the provider's 15 s timeout. */
export const TURN_BUDGET_MS = 30_000;
/** The account's lease: its budget, one more call and plenty to spare. A
 *  dead process's lease runs out by itself. */
export const LEASE_MS = 120_000;
/** MillionSend did not answer: the account waits this long. */
export const OUTAGE_BACKOFF_MS = 5 * 60_000;
/** MillionSend asked to slow down or refused the usage, or another process
 *  holds the lease. */
export const SHORT_WAIT_MS = 60_000;
/** Between two turns of an account that has more to send. */
export const NEXT_TURN_MS = 2_000;

/** When the account's job runs again; null when it has nothing to send. */
export type NextTurn = Date | null;

/**
 * One turn of an account's sends, the work of the `email-send` job: the
 * account's campaigns go out, under its lease (two processes never send for
 * one account), in what the daily quota leaves: the limit of the connection
 * less the larger of Pingo's own count of the UTC day and MillionSend's
 * (which counts test sends and other apps). The recipients go in turns, one
 * of each campaign, so campaigns sent together share the day. Each one is
 * marked SENDING before it is sent with its own id as the idempotency key: a
 * send a dead process or an outage left in flight goes again with the same
 * key and MillionSend answers the first one. It says when to come back: the
 * next turn, the end of a pause (the day's quota, an outage), or never (the
 * campaigns ended or were paused).
 */
@injectable()
export class SendAccountEmailsUseCase {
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

  async execute(accountId: string, now = new Date()): Promise<NextTurn> {
    const pausedUntil = await this.sends.pausedUntilInternal(accountId, now);
    if (pausedUntil) return pausedUntil;
    const leased = await this.sends.withAccountLeaseInternal(
      accountId,
      LEASE_MS,
      () => this.turn(accountId, performance.now() + TURN_BUDGET_MS),
    );
    if (leased.acquired) return leased.value;
    // The lease is on the connection row: with no row, nobody else sends.
    if (!(await this.connections.find(accountId))) {
      return this.pause(accountId, "disconnected");
    }
    return new Date(Date.now() + SHORT_WAIT_MS);
  }

  private async turn(accountId: string, deadline: number): Promise<NextTurn> {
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
    if (pingoSent >= connection.dailyLimit) return nextUtcDay(new Date());
    let providerSent: number;
    try {
      providerSent = (await this.provider.usage(apiKey)).sentToday;
    } catch (error) {
      const next = await this.onFailure(accountId, sendFailureOf(error));
      // A refusal of the usage itself is no recipient's, and would only
      // repeat: the account waits a little, not a turn.
      return next === CONTINUE ? new Date(Date.now() + SHORT_WAIT_MS) : next;
    }
    const size = Math.min(
      SENDS_PER_TURN,
      connection.dailyLimit - Math.max(pingoSent, providerSent),
    );
    if (size <= 0) return nextUtcDay(new Date());

    const campaigns = new Map(
      (await this.sends.sendingCampaignsInternal(accountId)).map((c) => [
        c.id,
        c,
      ]),
    );
    const batch = await this.sends.claimableInternal(accountId, size);
    if (batch.length === 0) {
      await this.sends.completeFinishedInternal(accountId, new Date());
      return null;
    }
    const contactIds = [...new Set(batch.map((r) => r.contactId))];
    const contacts = new Map(
      (
        await this.audience.find(accountId, { contactIds }, contactIds.length)
      ).map((c) => [c.id, c]),
    );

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
        { ...contact, email: contact.email },
      );
      if (outcome === "sent") continue;
      const stop = await this.onFailure(accountId, outcome, recipient.id);
      if (stop !== CONTINUE) return stop;
    }
    // The next turn finds what is left, or completes the campaigns.
    return new Date(Date.now() + NEXT_TURN_MS);
  }

  private async sendOne(
    accountId: string,
    apiKey: string,
    connection: { fromName: string; fromEmail: string; replyTo: string | null },
    campaign: SendingCampaign,
    recipient: SendCandidate,
    contact: AudienceContact & { email: string },
  ): Promise<"sent" | SendFailure> {
    const unsubscribeUrl = this.links.urlFor(recipient.id);
    // The template's copy with the contact's data, as it is now, and the
    // person's unsubscribe footer.
    const html = withUnsubscribeFooter(
      renderEmailHtml(campaign.copy.html, contact),
      unsubscribeUrl,
    );
    try {
      const { id } = await this.provider.send(apiKey, {
        fromName: connection.fromName,
        fromEmail: connection.fromEmail,
        to: contact.email,
        replyTo: connection.replyTo,
        subject: renderEmailSubject(campaign.copy.subject, contact),
        html,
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
   * Applies a failure of the account's usage or of one send (`recipientId`):
   * when the account sends again, or CONTINUE with the next recipient.
   */
  private async onFailure(
    accountId: string,
    failure: SendFailure,
    recipientId?: string,
  ): Promise<NextTurn | typeof CONTINUE> {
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
        return CONTINUE;
      case "rejected":
        await settle({ status: "FAILED", error: failure.reason });
        return CONTINUE;
      case "unavailable": {
        // It may have left: SENDING, to go again with the same key once the
        // account's back-off ends. An outage spends no attempt.
        if (recipientId) {
          await this.sends.leaveInFlightInternal(accountId, recipientId);
        }
        const retryAt = new Date(Date.now() + OUTAGE_BACKOFF_MS);
        await this.connections.backOffInternal(accountId, retryAt);
        return retryAt;
      }
      case "rate_limited":
        await settle({ status: "QUEUED" });
        return new Date(Date.now() + SHORT_WAIT_MS);
      case "quota_exhausted": {
        await settle({ status: "QUEUED" });
        // The day of the 429 itself, not of the turn's start.
        const resetsAt = nextUtcDay(new Date());
        await this.connections.pauseQuotaInternal(accountId, resetsAt);
        return resetsAt;
      }
      case "key_invalid":
        await settle({ status: "QUEUED" });
        await this.connections.markRefusedInternal(accountId, "INVALID", null);
        return this.pause(accountId, "connection_invalid");
      case "account_paused":
        await settle({ status: "QUEUED" });
        await this.connections.markRefusedInternal(
          accountId,
          "PAUSED",
          failure.reason,
        );
        return this.pause(accountId, "connection_paused");
    }
  }

  private async pause(
    accountId: string,
    reason: EmailCampaignPauseReason,
  ): Promise<null> {
    const paused = await this.sends.pauseSendingInternal(accountId, reason);
    if (paused > 0) {
      this.logger.warn({ accountId, paused, reason }, "campaigns paused");
    }
    return null;
  }
}
