import type {
  EmailWebhookDelivery,
  EmailWebhookOutcome,
  IEmailWebhookEventsRepository,
} from "@modules/email-marketing/domain/repository/email-webhook-events-repository.interface";

/** Deliveries in memory: each `webhookId` once; an e-mail id not in
 *  `knownEmails` is unknown. The changes themselves are the DB spec's. */
export class InMemoryEmailWebhookEventsRepository implements IEmailWebhookEventsRepository {
  readonly applied: EmailWebhookDelivery[] = [];
  readonly knownEmails = new Set<string>();

  async applyInternal(
    delivery: EmailWebhookDelivery,
  ): Promise<EmailWebhookOutcome> {
    const { change } = delivery;
    if (
      change.target === "recipient" &&
      !this.knownEmails.has(change.emailId) &&
      !delivery.recordUnknown
    ) {
      return "unknown_email";
    }
    const seen = this.applied.some(
      (d) =>
        d.accountId === delivery.accountId &&
        d.webhookId === delivery.webhookId,
    );
    if (seen) return "duplicate";
    this.applied.push(delivery);
    return change.target === "recipient" &&
      !this.knownEmails.has(change.emailId)
      ? "ignored"
      : "applied";
  }

  readonly told: { accountId: string; emailId: string; at: Date }[] = [];

  async tellClickInternal(
    accountId: string,
    emailId: string,
    at: Date,
  ): Promise<void> {
    this.told.push({ accountId, emailId, at });
  }

  async purge(before: Date): Promise<number> {
    const kept = this.applied.filter((d) => d.receivedAt >= before);
    const count = this.applied.length - kept.length;
    this.applied.splice(0, this.applied.length, ...kept);
    return count;
  }
}
