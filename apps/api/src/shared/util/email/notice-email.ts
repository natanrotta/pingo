import { escapeHtml } from "@shared/util/html";
import {
  EMAIL_PALETTE,
  type EmailLocale,
  renderEmailButton,
  renderPingoEmailLayout,
} from "./email-layout";

export interface NoticeEmail {
  locale: EmailLocale;
  subject: string;
  brandTagline: string;
  headline: string;
  /** What happened, and the name in it that stands out. */
  why: string;
  highlight: string;
  now: string;
  cta: string;
  url: string;
  footer: string;
  /** Absolute: an e-mail client resolves no app path. */
  logoUrl: string;
}

/** What an ADMIN reads when something of the account stopped: what happened,
 *  what it means now, and where to see it. */
export function renderNoticeEmail(notice: NoticeEmail): {
  subject: string;
  html: string;
  text: string;
} {
  const p = EMAIL_PALETTE;
  const why = notice.why
    .split(notice.highlight)
    .map(escapeHtml)
    .join(
      `<strong style="color:${p.textStrong};">${escapeHtml(notice.highlight)}</strong>`,
    );
  const bodyHtml = `<h1 style="margin:0;font-size:22px;line-height:1.35;font-weight:600;color:${p.textStrong};letter-spacing:-0.015em;">
                  ${escapeHtml(notice.headline)}
                </h1>
                <p style="margin:16px 0 0 0;font-size:15px;line-height:1.6;color:${p.textBody};">${why}</p>
                <p style="margin:16px 0 0 0;font-size:15px;line-height:1.6;color:${p.textBody};">${escapeHtml(notice.now)}</p>
                <div style="margin:28px 0 0 0;">
                  ${renderEmailButton(notice.url, notice.cta)}
                </div>`;

  return {
    subject: notice.subject,
    html: renderPingoEmailLayout({
      locale: notice.locale,
      subject: notice.subject,
      previewText: notice.why,
      brand: "Pingo",
      brandTagline: notice.brandTagline,
      logoUrl: notice.logoUrl,
      bodyHtml,
      footerHtml: `<p style="margin:0;font-size:12px;line-height:1.5;color:${p.textMuted};">${escapeHtml(notice.footer)}</p>`,
    }),
    text: [
      notice.headline,
      notice.why,
      notice.now,
      `${notice.cta}: ${notice.url}`,
      notice.footer,
    ].join("\n\n"),
  };
}
