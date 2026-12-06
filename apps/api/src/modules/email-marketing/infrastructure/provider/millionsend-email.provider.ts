import { inject, injectable } from "tsyringe";
import { z } from "zod";
import { DI_TOKENS } from "@core/container/tokens";
import { env } from "@core/config";
import { AppError } from "@shared/error";
import {
  emailKeyInvalid,
  emailProviderRejected,
  emailProviderUnavailable,
} from "@modules/email-marketing/application/service/email-errors";
import type {
  IEmailCampaignProvider,
  OutgoingEmail,
  ProviderAccount,
  ProviderDomainTracking,
  ProviderUsage,
  ProviderWebhookRequest,
} from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

const REQUEST_TIMEOUT_MS = 15_000;

const domainsSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      status: z.string(),
      capabilities: z.object({ sending: z.string().nullish() }).nullish(),
      shared: z.boolean().nullish(),
      sending_mode: z.string().nullish(),
    }),
  ),
  has_more: z.boolean().nullish(),
});

/** MillionSend's largest page. */
const DOMAINS_PAGE = 100;
/** A thousand domains is past any plan: the walk stops there. */
const MAX_DOMAIN_PAGES = 10;

const usageSchema = z.object({
  limits: z
    .object({ emails_per_day: z.number().int().positive().nullish() })
    .nullish(),
  today: z
    .object({
      emails_sent: z.number().int().nonnegative().nullish(),
      resets_at: z.string().nullish(),
    })
    .nullish(),
});

const sentSchema = z.object({ id: z.string().min(1) });

const webhookSchema = z.object({ id: z.string().min(1).max(128) });

/** `DELETE` answers the webhook it removed; its body is not needed. */
const anything = z.unknown();

const domainSchema = z.object({
  name: z.string(),
  open_tracking: z.boolean().nullish(),
  click_tracking: z.boolean().nullish(),
  tracking_subdomain: z.string().nullish(),
  records: z
    .array(
      z.object({
        record: z.string(),
        name: z.string(),
        type: z.string(),
        value: z.string(),
        status: z.string(),
      }),
    )
    .nullish(),
});

/** The record MillionSend adds for the tracking host. */
const TRACKING_RECORD = "tracking";

const toTracking = (
  domain: z.output<typeof domainSchema>,
): ProviderDomainTracking => {
  const record = domain.records?.find(
    (candidate) => candidate.record.toLowerCase() === TRACKING_RECORD,
  );
  return {
    name: domain.name,
    openTracking: domain.open_tracking === true,
    clickTracking: domain.click_tracking === true,
    subdomain: domain.tracking_subdomain || null,
    trackingRecord: record
      ? {
          name: record.name,
          type: record.type,
          value: record.value,
          status: record.status,
        }
      : null,
  };
};

const isNotFound = (error: unknown): boolean =>
  error instanceof AppError &&
  (error.details as { status?: unknown } | undefined)?.status === 404;

const errorSchema = z.object({ name: z.string().nullish() });

/** RFC 5322's specials: a display name with one is a quoted string. */
const SPECIALS = /[()<>[\]:;@\\,."]/;

/** `Name <email>`, the name quoted (with `\` and `"` escaped) when it has a
 *  special: `"Acme, Inc." <a@b.com>`. */
export function fromHeader(name: string, email: string): string {
  const display = SPECIALS.test(name)
    ? `"${name.replace(/[\\"]/g, (char) => `\\${char}`)}"`
    : name;
  return `${display} <${email}>`;
}

interface Call {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  json?: unknown;
  headers?: Record<string, string>;
}

/**
 * MillionSend's HTTP API (the wire format of Resend's). The key goes only in
 * the `Authorization` header of a request to `MILLIONSEND_API_URL`: never in
 * a log, an error or a URL.
 */
@injectable()
export class MillionSendEmailProvider implements IEmailCampaignProvider {
  constructor(
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async checkAccount(apiKey: string): Promise<ProviderAccount> {
    const [usage, domains] = await Promise.all([
      this.usage(apiKey),
      this.listDomains(apiKey),
    ]);
    if (usage.dailyLimit === null) {
      // A monthly or self-hosted plan: Pingo keeps its own default cap.
      this.logger.info(
        { path: "usage", outcome: "no_daily_cap" },
        "MillionSend",
      );
    }
    return {
      ...usage,
      domains: domains.map((domain) => ({
        id: domain.id,
        name: domain.name,
        // The shared inbox domain (`*.millionsend.email`) is MillionSend's,
        // not the customer's, and replies or receives only: never campaigns.
        canSendCampaigns:
          domain.status === "verified" &&
          domain.capabilities?.sending === "enabled" &&
          domain.shared !== true &&
          (domain.sending_mode ?? "open") === "open",
      })),
    };
  }

  async usage(apiKey: string): Promise<ProviderUsage> {
    const usage = await this.call(usageSchema, apiKey, { path: "usage" });
    const resetsAt = usage.today?.resets_at
      ? new Date(usage.today.resets_at)
      : null;
    return {
      dailyLimit: usage.limits?.emails_per_day ?? null,
      sentToday: usage.today?.emails_sent ?? 0,
      resetsAt: resetsAt && !Number.isNaN(resetsAt.getTime()) ? resetsAt : null,
    };
  }

  /** Every domain of the key, page by page (`has_more`, `after`). */
  private async listDomains(
    apiKey: string,
  ): Promise<z.output<typeof domainsSchema>["data"]> {
    const domains: z.output<typeof domainsSchema>["data"] = [];
    let after: string | undefined;
    for (let page = 0; page < MAX_DOMAIN_PAGES; page++) {
      const query = new URLSearchParams({ limit: String(DOMAINS_PAGE) });
      if (after) query.set("after", after);
      const { data, has_more } = await this.call(domainsSchema, apiKey, {
        path: `domains?${query.toString()}`,
      });
      domains.push(...data);
      after = data.at(-1)?.id;
      if (!has_more || !after) return domains;
    }
    this.logger.warn(
      { path: "domains", outcome: "too_many_pages" },
      "MillionSend",
    );
    return domains;
  }

  async send(apiKey: string, email: OutgoingEmail): Promise<{ id: string }> {
    const { id } = await this.call(sentSchema, apiKey, {
      method: "POST",
      path: "emails",
      headers: { "Idempotency-Key": email.idempotencyKey },
      json: {
        from: fromHeader(email.fromName, email.fromEmail),
        to: [email.to],
        subject: email.subject,
        html: email.html,
        ...(email.replyTo ? { reply_to: email.replyTo } : {}),
        tags: Object.entries(email.tags).map(([name, value]) => ({
          name,
          value,
        })),
        ...(email.unsubscribeUrl
          ? {
              headers: {
                "List-Unsubscribe": `<${email.unsubscribeUrl}>`,
                "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
              },
            }
          : {}),
      },
    });
    return { id };
  }

  async createWebhook(
    apiKey: string,
    webhook: ProviderWebhookRequest,
  ): Promise<{ id: string }> {
    const { id } = await this.call(webhookSchema, apiKey, {
      method: "POST",
      path: "webhooks",
      json: {
        endpoint: webhook.endpoint,
        events: webhook.events,
        signing_secret: webhook.signingSecret,
      },
    });
    return { id };
  }

  async deleteWebhook(apiKey: string, id: string): Promise<void> {
    try {
      await this.call(anything, apiKey, {
        method: "DELETE",
        path: `webhooks/${encodeURIComponent(id)}`,
      });
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
  }

  async domainTracking(
    apiKey: string,
    domainId: string,
  ): Promise<ProviderDomainTracking> {
    return toTracking(
      await this.call(domainSchema, apiKey, {
        path: `domains/${encodeURIComponent(domainId)}`,
      }),
    );
  }

  async enableTracking(
    apiKey: string,
    domainId: string,
    subdomain: string,
  ): Promise<ProviderDomainTracking> {
    return toTracking(
      await this.call(domainSchema, apiKey, {
        method: "PATCH",
        path: `domains/${encodeURIComponent(domainId)}`,
        json: {
          open_tracking: true,
          click_tracking: true,
          tracking_subdomain: subdomain,
        },
      }),
    );
  }

  private async call<S extends z.ZodTypeAny>(
    schema: S,
    apiKey: string,
    { method = "GET", path: target, json, headers }: Call,
  ): Promise<z.output<S>> {
    // Logged without its query (a cursor).
    const path = target.split("?")[0] as string;
    const url = new URL(
      target,
      `${env.MILLIONSEND_API_URL.replace(/\/+$/, "")}/`,
    );
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
          ...(json === undefined ? {} : { "Content-Type": "application/json" }),
          ...headers,
        },
        ...(json === undefined ? {} : { body: JSON.stringify(json) }),
        // A redirect would take the key along to wherever it points.
        redirect: "error",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      this.logger.warn({ path, outcome: "unreachable" }, "MillionSend");
      throw emailProviderUnavailable();
    }

    const body: unknown = await response.json().catch(() => null);
    // Only a 401 is about the key: a 403 refuses one e-mail (a domain).
    if (response.status === 401) throw emailKeyInvalid();
    if (!response.ok) {
      const name = errorSchema.safeParse(body).data?.name;
      const reason =
        name && /^[a-z0-9_]{1,64}$/.test(name)
          ? name
          : `http_${response.status}`;
      this.logger.warn(
        { path, status: response.status, reason },
        "MillionSend refused",
      );
      if (response.status >= 500) throw emailProviderUnavailable();
      throw emailProviderRejected(reason, response.status);
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      this.logger.warn({ path, outcome: "unexpected_body" }, "MillionSend");
      throw emailProviderUnavailable();
    }
    return parsed.data as z.output<S>;
  }
}
