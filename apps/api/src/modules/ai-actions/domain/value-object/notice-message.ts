import {
  AI_NOTICE_REASON_MAX,
  AI_NOTICE_REQUIRED_VARIABLES,
  AI_NOTICE_VARIABLES,
  AI_NOTICE_WORD_MAX,
  type AiNoticeBodyIssue,
  type AiNoticeVariable,
} from "@pingo/shared-types";

/** `{name}` in a message: what Pingo fills in. */
const VARIABLE = /\{([^{}\s]*)\}/g;

const isVariable = (name: string): name is AiNoticeVariable =>
  (AI_NOTICE_VARIABLES as readonly string[]).includes(name);

export interface NoticeBodyProblem {
  issue: AiNoticeBodyIssue;
  variables: string[];
}

/**
 * What stops an approval message from being saved: a variable the person needs
 * is missing (what is asked, and the two answers), one that does not exist, or
 * the agent's reason before the context Pingo wrote. Empty when it is fine.
 */
export function noticeBodyProblems(body: string): NoticeBodyProblem[] {
  const used = [...body.matchAll(VARIABLE)].map((match) => match[1] ?? "");
  const problems: NoticeBodyProblem[] = [];
  const missing = AI_NOTICE_REQUIRED_VARIABLES.filter(
    (name) => !used.includes(name),
  );
  if (missing.length > 0) {
    problems.push({ issue: "missing_variable", variables: missing });
  }
  const unknown = [...new Set(used.filter((name) => !isVariable(name)))];
  if (unknown.length > 0) {
    problems.push({ issue: "unknown_variable", variables: unknown });
  }
  const reason = body.indexOf("{motivo}");
  if (reason !== -1 && reason < body.indexOf("{contexto}")) {
    problems.push({ issue: "reason_before_context", variables: ["motivo"] });
  }
  return problems;
}

/**
 * The message with its variables filled in, in one pass: a value is never read
 * again, so a `{sim}` inside a contact's name or the agent's reason stays text.
 * Anything between braces that is no variable stays as it was written.
 */
export function renderNotice(
  skeleton: string,
  values: Record<AiNoticeVariable, string>,
): string {
  return skeleton
    .replace(VARIABLE, (whole, name: string) =>
      isVariable(name) ? values[name] : whole,
    )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const LINK =
  /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/\S*)?/gi;

/**
 * The agent's reason as it goes in a message: the only part Pingo did not
 * write. No link (an address the agent was talked into quoting would arrive
 * with Pingo's name on it), no line break or WhatsApp formatting, and short.
 */
export function cleanNoticeReason(reason: string | null): string {
  const text = (reason ?? "")
    .replace(LINK, "")
    .replace(/[*_~`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= AI_NOTICE_REASON_MAX) return text;
  return `${text.slice(0, AI_NOTICE_REASON_MAX - 1).trimEnd()}…`;
}

/** How an answer is compared: no accent, no case. */
export const foldWord = (word: string): string =>
  word.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

const WORD = /^[\p{L}\p{N}]+$/u;

/** One word each, and two that cannot be taken for each other. */
export function areNoticeWordsValid(yes: string, no: string): boolean {
  const valid = (word: string) =>
    WORD.test(word) && [...word].length <= AI_NOTICE_WORD_MAX;
  return valid(yes) && valid(no) && foldWord(yes) !== foldWord(no);
}
