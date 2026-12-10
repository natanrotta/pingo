import {
  AI_NOTICE_REQUIRED_VARIABLES,
  AI_NOTICE_WORD_MAX,
  type AiNoticeVariable,
} from "@pingo/shared-types";

/** A variable as it is written in the message. */
export const noticeToken = (variable: AiNoticeVariable): string =>
  `{${variable}}`;

/** The required variables the message does not have: without them the person
 *  cannot tell what is asked nor what to answer. */
export function missingNoticeVariables(body: string): AiNoticeVariable[] {
  return AI_NOTICE_REQUIRED_VARIABLES.filter(
    (variable) => !body.includes(noticeToken(variable)),
  );
}

/** Puts a variable at the end of the message, apart from the last word. */
export function appendNoticeVariable(
  body: string,
  variable: AiNoticeVariable,
): string {
  const gap = body === "" || /\s$/.test(body) ? "" : " ";
  return `${body}${gap}${noticeToken(variable)}`;
}

/** An answer word as it is kept: upper-cased, up to its limit. */
export const normalizeNoticeWord = (value: string): string =>
  value.toUpperCase().slice(0, AI_NOTICE_WORD_MAX);
