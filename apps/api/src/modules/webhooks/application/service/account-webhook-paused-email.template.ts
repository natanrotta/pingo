import { escapeHtml } from "@shared/util/html";
import {
  EMAIL_PALETTE,
  type EmailLocale,
  renderEmailButton,
  renderPingoEmailLayout,
  resolveEmailLocale,
  stripHtml,
} from "@shared/util/email/email-layout";

export interface AccountWebhookPausedEmailVars {
  userName: string;
  /** Only the host: the rest of the URL may carry a token. */
  host: string;
  reason: "failures" | "gone";
  /** How many given up in a row pause a webhook. */
  failures: number;
  settingsUrl: string;
  /** Absolute: an e-mail client resolves no app path. */
  logoUrl: string;
  locale?: string;
}

interface Copy {
  subject: string;
  brandTagline: string;
  headline: (name: string) => string;
  why: Record<
    AccountWebhookPausedEmailVars["reason"],
    (host: string, failures: number) => string
  >;
  now: string;
  cta: string;
  footer: string;
}

const strong = (text: string): string =>
  `<strong style="color:${EMAIL_PALETTE.textStrong};">${text}</strong>`;

const COPY: Record<EmailLocale, Copy> = {
  "pt-BR": {
    subject: "Um webhook da sua conta foi pausado — Pingo",
    brandTagline: "Pingo · Seu gateway de mensagens",
    headline: (name) => `Olá, ${name}`,
    why: {
      failures: (host, failures) =>
        `O endereço ${strong(host)} não aceitou ${failures} entregas seguidas, mesmo depois das novas tentativas. Por isso, pausamos esse webhook.`,
      gone: (host) =>
        `O endereço ${strong(host)} respondeu que não existe mais (410). Por isso, pausamos esse webhook.`,
    },
    now: "Enquanto ele estiver pausado, o que acontece na conta não é enviado para esse endereço. As entregas que falharam ficam guardadas por 7 dias: corrija o endereço, retome o webhook e reenvie.",
    cta: "Ver webhooks",
    footer: "Você recebeu este e-mail porque administra esta conta na Pingo.",
  },
  en: {
    subject: "A webhook of your account was paused — Pingo",
    brandTagline: "Pingo · Your messaging gateway",
    headline: (name) => `Hi ${name},`,
    why: {
      failures: (host, failures) =>
        `The address ${strong(host)} did not accept ${failures} deliveries in a row, even after the retries, so we paused this webhook.`,
      gone: (host) =>
        `The address ${strong(host)} answered that it no longer exists (410), so we paused this webhook.`,
    },
    now: "While it is paused, what happens in the account is not sent to this address. The deliveries that failed are kept for 7 days: fix the address, resume the webhook and send them again.",
    cta: "See webhooks",
    footer: "You got this email because you manage this account on Pingo.",
  },
  es: {
    subject: "Se pausó un webhook de tu cuenta — Pingo",
    brandTagline: "Pingo · Tu gateway de mensajería",
    headline: (name) => `Hola, ${name}`,
    why: {
      failures: (host, failures) =>
        `La dirección ${strong(host)} no aceptó ${failures} entregas seguidas, incluso después de los reintentos. Por eso pausamos este webhook.`,
      gone: (host) =>
        `La dirección ${strong(host)} respondió que ya no existe (410). Por eso pausamos este webhook.`,
    },
    now: "Mientras esté pausado, lo que ocurre en la cuenta no se envía a esta dirección. Las entregas que fallaron se guardan 7 días: corrige la dirección, reanuda el webhook y vuelve a enviarlas.",
    cta: "Ver webhooks",
    footer: "Recibiste este correo porque administras esta cuenta en Pingo.",
  },
};

/** What an ADMIN reads when Pingo paused a webhook of the account. */
export function renderAccountWebhookPausedEmail(
  vars: AccountWebhookPausedEmailVars,
): { subject: string; html: string; text: string } {
  const locale = resolveEmailLocale(vars.locale);
  const copy = COPY[locale];
  const p = EMAIL_PALETTE;
  const headline = copy.headline(vars.userName);
  // Controlled HTML: the host is the only value in it, and it is escaped.
  const why = copy.why[vars.reason](escapeHtml(vars.host), vars.failures);

  const bodyHtml = `<h1 style="margin:0;font-size:22px;line-height:1.35;font-weight:600;color:${p.textStrong};letter-spacing:-0.015em;">
                  ${escapeHtml(headline)}
                </h1>
                <p style="margin:16px 0 0 0;font-size:15px;line-height:1.6;color:${p.textBody};">${why}</p>
                <p style="margin:16px 0 0 0;font-size:15px;line-height:1.6;color:${p.textBody};">${escapeHtml(copy.now)}</p>
                <div style="margin:28px 0 0 0;">
                  ${renderEmailButton(vars.settingsUrl, copy.cta)}
                </div>`;

  return {
    subject: copy.subject,
    html: renderPingoEmailLayout({
      locale,
      subject: copy.subject,
      previewText: stripHtml(why),
      brand: "Pingo",
      brandTagline: copy.brandTagline,
      logoUrl: vars.logoUrl,
      bodyHtml,
      footerHtml: `<p style="margin:0;font-size:12px;line-height:1.5;color:${p.textMuted};">${escapeHtml(copy.footer)}</p>`,
    }),
    text: [
      headline,
      stripHtml(copy.why[vars.reason](vars.host, vars.failures)),
      copy.now,
      `${copy.cta}: ${vars.settingsUrl}`,
      copy.footer,
    ].join("\n\n"),
  };
}
