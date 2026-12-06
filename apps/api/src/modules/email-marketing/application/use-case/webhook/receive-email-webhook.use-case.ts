import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { parseEmailWebhookPayload } from "@modules/email-marketing/application/dto/email-webhook-event.dto";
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

/** `refused`: 401, nothing said. `retry`: a 5xx, MillionSend delivers it
 *  again. `done`: 204. */
export type EmailWebhookAnswer = "refused" | "retry" | "done";

/** An event about an e-mail no recipient has yet: the send loop saves
 *  MillionSend's id right after its answer, so a fresh event is answered 503
 *  and its `webhook-id` is not recorded. MillionSend delivers it again 5 s
 *  later and then 5 min later, so 7 min covers both retries with room for
 *  clock skew. Older than that, it is a test send or another app's e-mail:
 *  recorded as seen and left (logged at debug). */
export const UNKNOWN_EMAIL_GRACE_MS = 7 * 60_000;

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
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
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

    const outcome = await this.events.applyInternal({
      accountId: receiver.accountId,
      webhookId: headers.id as string,
      type: event.type,
      receivedAt: now,
      change: webhookChangeOf(event),
      recordUnknown:
        event.type === "other" ||
        now.getTime() - event.createdAt.getTime() >= UNKNOWN_EMAIL_GRACE_MS,
    });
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
    return outcome === "unknown_email" ? "retry" : "done";
  }
}
