import type { EmailDeliverabilityAlertDTO } from "@pingo/shared-types";
import type { EmailSuppressionReason } from "../repository/email-suppressions-repository.interface";

/** A problem status of a recipient. A higher rank wins: a later event of a
 *  lower one never takes it back (COMPLAINED > BOUNCED > FAILED/SUPPRESSED >
 *  DELIVERED > SENT). */
export const RECIPIENT_STATUS_RANK = {
  COMPLAINED: 5,
  BOUNCED: 4,
  FAILED: 3,
  SUPPRESSED: 3,
  DELIVERED: 2,
  SENT: 1,
} as const;

/** What one event says about the recipient of its e-mail. Dates are only
 *  ever set once (the first event wins), whatever the order of arrival. */
export type RecipientChange =
  | { kind: "sent"; at: Date }
  | { kind: "delivered"; at: Date }
  /** `byClick`: MillionSend recorded it because of a click (1 ms before it). */
  | { kind: "opened"; at: Date; byClick: boolean }
  /** Also an open 1 ms before it, when none was recorded yet. */
  | { kind: "clicked"; at: Date; link: string | null }
  /** A machine made the click stamped `clickAt`: it and its open go back. */
  | { kind: "click_retracted"; clickAt: Date }
  | {
      kind: "problem";
      status: "BOUNCED" | "COMPLAINED" | "FAILED" | "SUPPRESSED";
      at: Date;
      /** The recipient's `error`; `null` keeps it. */
      error: string | null;
      /** Adds the address to the account's suppression list. */
      suppress: EmailSuppressionReason | null;
    };

/** What a team-level event says about the account's connection. */
export type AccountChange =
  /** MillionSend's day is over: no send before `resetsAt`. */
  | { kind: "quota"; resetsAt: Date }
  /** `paused` also pauses the connection and its SENDING campaigns. */
  | {
      kind: "deliverability";
      alert: Omit<EmailDeliverabilityAlertDTO, "at">;
      at: Date;
    };

export type EmailWebhookChange =
  | { target: "recipient"; emailId: string; change: RecipientChange }
  | { target: "account"; change: AccountChange }
  | { target: "none" };

/** The public path of the unsubscribe links; `app.ts` mounts its routes there. */
export const EMAIL_UNSUBSCRIBE_PATH = "/api/email/unsubscribe";

/** MillionSend's suppression reason that is Pingo's list too. */
const SUPPRESSED_BY_LIST = "recipient_suppressed";
/** Before the kind of a bounce, in the recipient's `error`. */
export const BOUNCE_PREFIX = "bounce_";
/** Only a hard bounce suppresses; a transient one may deliver next time. */
const PERMANENT_BOUNCE = "permanent";

/** An event as `parseEmailWebhookPayload` reads it (or one Pingo ignores). */
export type EmailWebhookEventInput =
  | {
      type: "email.sent" | "email.delivered" | "email.complained";
      createdAt: Date;
      emailId: string;
    }
  | {
      type: "email.opened";
      createdAt: Date;
      emailId: string;
      openAt: Date | null;
      openReason: string | null;
    }
  | {
      type: "email.clicked";
      createdAt: Date;
      emailId: string;
      clickAt: Date | null;
      link: string | null;
    }
  | {
      type: "email.prefetched";
      createdAt: Date;
      emailId: string;
      clickAt: Date | null;
    }
  | {
      type: "email.bounced";
      createdAt: Date;
      emailId: string;
      bounceType: string | null;
    }
  | {
      type: "email.failed" | "email.suppressed";
      createdAt: Date;
      emailId: string;
      reason: string | null;
    }
  | {
      type: "quota.reached" | "quota.paused";
      createdAt: Date;
      resetsAt: Date | null;
    }
  | {
      type: "deliverability.warning" | "deliverability.paused";
      createdAt: Date;
      metric: string | null;
      rate: number | null;
      limit: number | null;
    }
  | { type: "other" };

const MAX_LINK_LENGTH = 1000;

/** Which address was clicked, without what may say who clicked it (the query,
 *  the fragment, a login). The link to unsubscribe is signed for one person:
 *  it is none. */
function linkOf(link: string | null): string | null {
  if (!link || !URL.canParse(link)) return null;
  const { protocol, host, pathname } = new URL(link);
  if (protocol !== "https:" && protocol !== "http:") return null;
  if (pathname.startsWith(EMAIL_UNSUBSCRIBE_PATH)) return null;
  return `${protocol}//${host}${pathname}`.slice(0, MAX_LINK_LENGTH);
}

/** What Pingo does with an event (Padrões E and F of the roadmap). */
export function webhookChangeOf(
  event: EmailWebhookEventInput,
): EmailWebhookChange {
  const recipient = (emailId: string, change: RecipientChange) =>
    ({ target: "recipient", emailId, change }) as const;
  switch (event.type) {
    case "email.sent":
      return recipient(event.emailId, { kind: "sent", at: event.createdAt });
    case "email.delivered":
      return recipient(event.emailId, {
        kind: "delivered",
        at: event.createdAt,
      });
    case "email.opened":
      return recipient(event.emailId, {
        kind: "opened",
        at: event.openAt ?? event.createdAt,
        byClick: event.openReason === "click",
      });
    case "email.clicked":
      return recipient(event.emailId, {
        kind: "clicked",
        at: event.clickAt ?? event.createdAt,
        link: linkOf(event.link),
      });
    case "email.prefetched":
      // A prefetched open is never counted (it never fired `email.opened`):
      // only a prefetched click takes something back.
      return event.clickAt
        ? recipient(event.emailId, {
            kind: "click_retracted",
            clickAt: event.clickAt,
          })
        : { target: "none" };
    case "email.bounced": {
      const type = (event.bounceType ?? "undetermined").toLowerCase();
      return recipient(event.emailId, {
        kind: "problem",
        status: "BOUNCED",
        at: event.createdAt,
        error: `${BOUNCE_PREFIX}${type}`,
        suppress: type === PERMANENT_BOUNCE ? "bounced" : null,
      });
    }
    case "email.complained":
      return recipient(event.emailId, {
        kind: "problem",
        status: "COMPLAINED",
        at: event.createdAt,
        error: null,
        suppress: "complained",
      });
    case "email.failed":
      return recipient(event.emailId, {
        kind: "problem",
        status: "FAILED",
        at: event.createdAt,
        error: event.reason ?? "provider_error",
        suppress: null,
      });
    case "email.suppressed":
      return recipient(event.emailId, {
        kind: "problem",
        status: "SUPPRESSED",
        at: event.createdAt,
        error: event.reason ?? "ineligible",
        suppress: event.reason === SUPPRESSED_BY_LIST ? "suppressed" : null,
      });
    case "quota.reached":
    case "quota.paused":
      return event.resetsAt
        ? {
            target: "account",
            change: { kind: "quota", resetsAt: event.resetsAt },
          }
        : { target: "none" };
    case "deliverability.warning":
    case "deliverability.paused":
      return {
        target: "account",
        change: {
          kind: "deliverability",
          at: event.createdAt,
          alert: {
            kind: event.type === "deliverability.paused" ? "paused" : "warning",
            metric: event.metric ?? "unknown",
            rate: event.rate,
            limit: event.limit,
          },
        },
      };
    case "other":
      return { target: "none" };
  }
}
