import { z } from "zod";
import { EMAIL_WEBHOOK_EVENTS } from "@pingo/shared-types";
import type { EmailWebhookEventInput } from "@modules/email-marketing/domain/value-object/email-webhook-change";

/** Every event the webhook subscribes to has a schema below. */
const SUBSCRIBED: ReadonlySet<string> = new Set(EMAIL_WEBHOOK_EVENTS);

/** An instant as MillionSend writes it: ISO 8601, or epoch milliseconds. */
const instant = z
  .union([z.string().max(64), z.number().finite()])
  .transform((value, ctx) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "bad instant" });
      return z.NEVER;
    }
    return date;
  });

/** MillionSend's names (an error, a bounce type, a metric): short words. */
const name = z
  .string()
  .max(64)
  .transform((value) => value.trim())
  .pipe(z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/));

const emailData = z.object({ email_id: z.string().min(1).max(128) });

const at = z.object({ created_at: instant });

/**
 * The body of a delivery of MillionSend's webhook: `{type, created_at,
 * data}`, read only as far as Pingo uses it. Anything else is `other`.
 */
export const EmailWebhookPayloadSchema = z.discriminatedUnion("type", [
  at.extend({
    type: z.enum(["email.sent", "email.delivered", "email.complained"]),
    data: emailData,
  }),
  at.extend({
    type: z.literal("email.opened"),
    data: emailData.extend({
      open: z
        .object({ timestamp: instant.nullish(), reason: z.string().nullish() })
        .nullish(),
    }),
  }),
  at.extend({
    type: z.literal("email.clicked"),
    data: emailData.extend({
      click: z
        .object({ timestamp: instant.nullish(), link: z.unknown() })
        .nullish(),
    }),
  }),
  at.extend({
    type: z.literal("email.prefetched"),
    data: emailData.extend({
      click: z.object({ timestamp: instant.nullish() }).nullish(),
    }),
  }),
  at.extend({
    type: z.literal("email.bounced"),
    data: emailData.extend({
      bounce: z.object({ type: name.nullish() }).nullish(),
    }),
  }),
  at.extend({
    type: z.literal("email.failed"),
    data: emailData.extend({
      failed: z.object({ reason: name.nullish() }).nullish(),
    }),
  }),
  at.extend({
    type: z.literal("email.suppressed"),
    data: emailData.extend({
      suppressed: z.object({ reason: name.nullish() }).nullish(),
    }),
  }),
  at.extend({
    type: z.enum(["quota.reached", "quota.paused"]),
    data: z.object({ resets_at: instant.nullish() }),
  }),
  at.extend({
    type: z.enum(["deliverability.warning", "deliverability.paused"]),
    data: z.object({
      metric: name.nullish(),
      rate: z.number().finite().nullish(),
      limit: z.number().finite().nullish(),
    }),
  }),
]);

/** The event of a body, `{ type: "other" }` for a type Pingo does not use,
 *  `null` for a body that is not one. */
export function parseEmailWebhookPayload(
  body: unknown,
): EmailWebhookEventInput | null {
  const type = z.object({ type: z.string() }).safeParse(body);
  if (!type.success) return null;
  if (!SUBSCRIBED.has(type.data.type)) return { type: "other" };
  const parsed = EmailWebhookPayloadSchema.safeParse(body);
  if (!parsed.success) return null;
  const event = parsed.data;
  const createdAt = event.created_at;
  switch (event.type) {
    case "email.sent":
    case "email.delivered":
    case "email.complained":
      return { type: event.type, createdAt, emailId: event.data.email_id };
    case "email.opened":
      return {
        type: event.type,
        createdAt,
        emailId: event.data.email_id,
        openAt: event.data.open?.timestamp ?? null,
        openReason: event.data.open?.reason ?? null,
      };
    case "email.clicked": {
      const link = event.data.click?.link;
      return {
        type: event.type,
        createdAt,
        emailId: event.data.email_id,
        clickAt: event.data.click?.timestamp ?? null,
        // An odd one is no reason to lose the click.
        link: typeof link === "string" ? link : null,
      };
    }
    case "email.prefetched":
      return {
        type: event.type,
        createdAt,
        emailId: event.data.email_id,
        clickAt: event.data.click?.timestamp ?? null,
      };
    case "email.bounced":
      return {
        type: event.type,
        createdAt,
        emailId: event.data.email_id,
        bounceType: event.data.bounce?.type ?? null,
      };
    case "email.failed":
      return {
        type: event.type,
        createdAt,
        emailId: event.data.email_id,
        reason: event.data.failed?.reason ?? null,
      };
    case "email.suppressed":
      return {
        type: event.type,
        createdAt,
        emailId: event.data.email_id,
        reason: event.data.suppressed?.reason ?? null,
      };
    case "quota.reached":
    case "quota.paused":
      return {
        type: event.type,
        createdAt,
        resetsAt: event.data.resets_at ?? null,
      };
    case "deliverability.warning":
    case "deliverability.paused":
      return {
        type: event.type,
        createdAt,
        metric: event.data.metric ?? null,
        rate: event.data.rate ?? null,
        limit: event.data.limit ?? null,
      };
  }
}
