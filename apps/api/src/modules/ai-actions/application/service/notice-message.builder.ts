import { inject, injectable } from "tsyringe";
import type {
  AiActionKindOrHandoff,
  AiNoticeType,
  AiNoticeVariable,
} from "@pingo/shared-types";
import {
  AI_ACTION_HANDOFF_KIND,
  AI_ACTION_VALID_HOURS,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import {
  cleanNoticeReason,
  renderNotice,
} from "@modules/ai-actions/domain/value-object/notice-message";
import { i18n } from "@shared/i18n";
import type { AppConfig } from "@shared/provider/app-config.interface";

/** A failure of which nobody knows whether it was done has its own text. */
export type NoticeTextType = AiNoticeType | "unconfirmed";

/** What a notice is about: an action, or the example of a preview. */
export interface NoticeSubject {
  agentName: string;
  kind: AiActionKindOrHandoff;
  title: string;
  summary: string | null;
  targetLabel: string | null;
  /** The agent's words. */
  reason: string | null;
  error: string | null;
  code: string;
  /** The request itself: the link opens it. None in a preview. */
  actionId?: string;
}

/** The message and the two answers an account uses; what it did not set is
 *  the default of its language. */
export interface NoticeWording {
  body: string | null;
  yesWord: string | null;
  noWord: string | null;
}

const HISTORY_TAB = "tab=history";

/**
 * Writes the WhatsApp notices (approval, handoff, failure) from the same
 * variables. Everything in them is Pingo's, from what the action stored, but
 * the agent's reason, which goes in cleaned and after the context.
 */
@injectable()
export class NoticeMessageBuilder {
  constructor(
    @inject(DI_TOKENS.AppConfig) private readonly config: AppConfig,
  ) {}

  private text(
    key: string,
    language: string,
    params?: Record<string, unknown>,
  ): string {
    return i18n.t(`actions:notices.${key}`, { lng: language, ...params });
  }

  defaults(language: string): { body: string; yes: string; no: string } {
    return {
      body: this.text("defaults.body", language),
      yes: this.text("defaults.yes", language),
      no: this.text("defaults.no", language),
    };
  }

  /** The two answers in use. */
  words(wording: NoticeWording, language: string): { yes: string; no: string } {
    const defaults = this.defaults(language);
    return {
      yes: wording.yesWord ?? defaults.yes,
      no: wording.noWord ?? defaults.no,
    };
  }

  /** "Se você aprovar: …": one text per kind of action. */
  effectOf(kind: AiActionKindOrHandoff, language: string): string {
    return kind === AI_ACTION_HANDOFF_KIND
      ? this.text("handoffResult", language)
      : this.text(`results.${kind}`, language);
  }

  /** Where the user answers in the dashboard. */
  link(type: NoticeTextType, actionId?: string): string {
    const base = `${this.config.FRONTEND_URL.replace(/\/$/, "")}/ai-actions`;
    const query = [
      type === "failure" && HISTORY_TAB,
      actionId && `action=${encodeURIComponent(actionId)}`,
    ].filter(Boolean);
    return query.length ? `${base}?${query.join("&")}` : base;
  }

  private context(subject: NoticeSubject): string {
    const plain = (value: string) => value.replace(/[*_~`]/g, "").trim();
    const title = plain(subject.title);
    return [
      `*${title}*`,
      subject.summary && plain(subject.summary),
      subject.targetLabel &&
        !title.includes(plain(subject.targetLabel)) &&
        plain(subject.targetLabel),
    ]
      .filter(Boolean)
      .join("\n");
  }

  compose(
    type: NoticeTextType,
    subject: NoticeSubject,
    wording: NoticeWording,
    language: string,
  ): string {
    const words = this.words(wording, language);
    const reason = cleanNoticeReason(subject.reason);
    const values: Record<AiNoticeVariable, string> = {
      agente: subject.agentName.replace(/[*_~`]/g, ""),
      contexto: this.context(subject),
      motivo: reason || this.text("noReason", language),
      resultado:
        type === "failure"
          ? cleanNoticeReason(subject.error) ||
            this.text("unknownError", language)
          : this.effectOf(subject.kind, language),
      sim: words.yes,
      nao: words.no,
      link: this.link(type, subject.actionId),
    };
    if (type !== "approval") {
      return renderNotice(this.text(`${type}.body`, language), values);
    }
    const body = wording.body ?? this.defaults(language).body;
    // Fixed, under whatever the account wrote: what "SIM AB12" names.
    const reference = this.text("reference", language, {
      code: subject.code,
      hours: AI_ACTION_VALID_HOURS,
    });
    return `${renderNotice(body, values)}\n\n_${reference}_`;
  }

  /** The request a preview shows. */
  sample(type: AiNoticeType, language: string): NoticeSubject {
    const of = (field: string) =>
      this.text(`sample.${type}.${field}`, language);
    return {
      agentName: this.text("sample.agent", language),
      kind: type === "handoff" ? AI_ACTION_HANDOFF_KIND : "lose_deal",
      title: of("title"),
      summary: of("summary"),
      targetLabel: of("target"),
      reason: type === "failure" ? null : of("reason"),
      error: type === "failure" ? of("error") : null,
      code: "AB12",
    };
  }

  code(code: string, language: string): string {
    return this.text("code", language, { code });
  }

  /** "Which one?": the requests that wait, each with the answer that names it. */
  which(
    listed: { code: string; title: string }[],
    total: number,
    words: { yes: string; no: string },
    language: string,
  ): string {
    const more = total - listed.length;
    return [
      this.text("reply.which", language, { count: total }),
      "",
      ...listed.map(({ code, title }) =>
        this.text("reply.whichLine", language, { ...words, code, title }),
      ),
      ...(more > 0
        ? [
            "",
            this.text("reply.whichMore", language, {
              count: more,
              link: this.link("approval"),
            }),
          ]
        : []),
    ].join("\n");
  }

  reply(
    key: string,
    language: string,
    params?: Record<string, unknown>,
  ): string {
    return this.text(`reply.${key}`, language, params);
  }
}
