import type {
  IEventInbox,
  DeferredEvent,
} from "@shared/provider/event-inbox.interface";
import type { EmailWebhookDelivery } from "@modules/email-marketing/domain/repository/email-webhook-events-repository.interface";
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

/** A click a machine made is taken back seconds later: the account hears of a
 *  click only after this long, since a webhook cannot be taken back. */
export const CLICK_TOLD_AFTER_MS = 60_000;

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
    @inject(DI_TOKENS.EventInbox) private readonly deferred: IEventInbox,
  ) {}

  async execute(
    { connectionId, headers, body }: ReceiveEmailWebhookInput,
    now = new Date(),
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
    const outcome = await this.events.applyInternal({
      ...delivery,
      recordUnknown: event.type === "other",
    });
    if (outcome === "unknown_email") {
      await this.deferred.schedule(
        {
          source: "email",
          targetId: connectionId,
          accountId: receiver.accountId,
          kind: event.type,
          payload: delivery,
        },
        delivery.webhookId,
      );
    }
    return "done";
  }
  async retry(event: DeferredEvent): Promise<boolean | "ignored"> {
    const receiver = await this.connections.findWebhookReceiverInternal(
      event.targetId,
    );
    if (!receiver?.secret || receiver.accountId !== event.accountId)
      return "ignored";
    const delivery = event.payload as EmailWebhookDelivery;
    const outcome = await this.events.applyInternal({
      ...delivery,
      accountId: event.accountId,
      recordUnknown: false,
    });
    if (outcome === "unknown_email") return false;
    return outcome === "ignored" ? "ignored" : true;
  }
}
