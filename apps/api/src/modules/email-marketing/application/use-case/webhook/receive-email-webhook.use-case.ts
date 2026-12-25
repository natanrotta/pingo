import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { parseEmailWebhookPayload } from "@modules/email-marketing/application/dto/email-webhook-event.dto";
import type { IEmailSendQueue } from "@modules/email-marketing/domain/provider/email-send-queue.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import type { IEmailWebhookEventsRepository } from "@modules/email-marketing/domain/repository/email-webhook-events-repository.interface";
import { webhookChangeOf } from "@modules/email-marketing/domain/value-object/email-webhook-change";
import {
  verifyStandardWebhook,
  type StandardWebhookHeaders,
} from "@modules/email-marketing/util/standard-webhook-signature";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export interface ReceiveEmailWebhookInput {
  /** The id in the URL: whose secret signs it. */
  connectionId: string;
  headers: StandardWebhookHeaders;
  /** The exact bytes MillionSend signed. */
  body: Buffer;
}

/** `refused`: 401, nothing said. `done`: 204. A signed delivery is always
 *  answered 2xx: a 5xx would fail MillionSend's "Enviar evento de teste" and
 *  count toward disabling the endpoint. */
export type EmailWebhookAnswer = "refused" | "done";

/** An event about an e-mail no recipient has yet: the send job saves
 *  MillionSend's id milliseconds after its answer, so the event is tried again
 *  in the request for up to this long before it is recorded as ignored (a test
 *  event, a test send or another app's e-mail; logged at debug). */
export const UNKNOWN_EMAIL_WAIT_MS = 3_000;
const UNKNOWN_EMAIL_POLL_MS = 250;

/** A click a machine made is taken back seconds later: the account hears of a
 *  click only after this long, since a webhook cannot be taken back. */
export const CLICK_TOLD_AFTER_MS = 60_000;

const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * A delivery of MillionSend's webhook, applied in the request (a few guarded
 * UPDATEs): the signature with the connection's own secret on the raw body,
 * then the event, once per `webhook-id`, in any order.
 */
@injectable()
export class ReceiveEmailWebhookUseCase {
  constructor(
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
    @inject(DI_TOKENS.EmailWebhookEventsRepository)
    private readonly events: IEmailWebhookEventsRepository,
    @inject(DI_TOKENS.EmailSendQueue)
    private readonly queue: IEmailSendQueue,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(
    { connectionId, headers, body }: ReceiveEmailWebhookInput,
    now = new Date(),
    wait: (ms: number) => Promise<void> = pause,
  ): Promise<EmailWebhookAnswer> {
    const receiver =
      await this.connections.findWebhookReceiverInternal(connectionId);
    if (!receiver?.secret) return "refused";
    if (
      verifyStandardWebhook(receiver.secret, headers, body, now) !== "valid"
    ) {
      return "refused";
    }

    let json: unknown;
    try {
      json = JSON.parse(body.toString("utf8"));
    } catch {
      json = null;
    }
    const event = parseEmailWebhookPayload(json);
    if (!event) {
      // Signed by MillionSend, so not worth a retry: it would never parse.
      this.logger.warn(
        { accountId: receiver.accountId, outcome: "unreadable_event" },
        "MillionSend webhook",
      );
      return "done";
    }

    const delivery = {
      accountId: receiver.accountId,
      webhookId: headers.id as string,
      type: event.type,
      receivedAt: now,
      change: webhookChangeOf(event),
    };
    const { change } = delivery;
    if (change.target === "recipient" && change.change.kind === "clicked") {
      // Asked for before it is saved: a crash in between tells nothing twice,
      // and loses no click.
      await this.queue.tellClickAt(
        {
          accountId: receiver.accountId,
          emailId: change.emailId,
          at: change.change.at,
        },
        new Date(now.getTime() + CLICK_TOLD_AFTER_MS),
      );
    }
    let outcome = await this.events.applyInternal({
      ...delivery,
      recordUnknown: event.type === "other",
    });
    for (
      let waited = 0;
      outcome === "unknown_email" && waited < UNKNOWN_EMAIL_WAIT_MS;
      waited += UNKNOWN_EMAIL_POLL_MS
    ) {
      await wait(UNKNOWN_EMAIL_POLL_MS);
      outcome = await this.events.applyInternal({
        ...delivery,
        recordUnknown: waited + UNKNOWN_EMAIL_POLL_MS >= UNKNOWN_EMAIL_WAIT_MS,
      });
    }
    if (outcome === "ignored") {
      this.logger.debug(
        {
          accountId: receiver.accountId,
          type: event.type,
          outcome: "unknown_email_ignored",
        },
        "MillionSend webhook",
      );
    }
    return "done";
  }
}
