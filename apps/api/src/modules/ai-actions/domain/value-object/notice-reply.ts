import { foldWord } from "./notice-message";

export interface NoticeReply {
  decision: "approved" | "refused";
  /** The code of the request it names ("SIM AB12"); null when it names none. */
  code: string | null;
}

const CODE = /^[a-z0-9]{4}$/;

/**
 * What a WhatsApp answer decides: the account's word for yes or for no, in any
 * case and with or without accents, alone or followed by the code of a
 * request. Anything else decides nothing (null): a sentence that happens to
 * hold the word is not an answer.
 */
export function parseNoticeReply(
  text: string,
  words: { yes: string; no: string },
): NoticeReply | null {
  const tokens = foldWord(text)
    .replace(/[.!?,;:*_~"'`()]+/g, " ")
    .trim()
    .split(/\s+/);
  const [word, code, ...rest] = tokens;
  if (!word || rest.length > 0) return null;
  if (code !== undefined && !CODE.test(code)) return null;
  const decision =
    word === foldWord(words.yes)
      ? "approved"
      : word === foldWord(words.no)
        ? "refused"
        : null;
  if (!decision) return null;
  return { decision, code: code?.toUpperCase() ?? null };
}
