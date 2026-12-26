import { THIRD_PARTY_NOTICE, wrapUntrusted } from "./untrusted-data.builder";

/** What `structuredContent` carries, in the shape of `answerSchema`. */
export interface StructuredAnswer<T> {
  notice?: string;
  data: T;
}

export type ToolContent<T = unknown> =
  | {
      type: "text";
      text: string;
      /** The same answer as data, for the clients that read it so. */
      structured?: StructuredAnswer<T>;
    }
  | { type: "image" | "audio"; data: string; mimeType: string };

/** A long text is cut: one field must not fill the model's context. */
const MAX_TEXT_IN_ANSWER = 4000;

export const cutText = (text: string, most: number): string =>
  text.length > most ? `${text.slice(0, most)}… [truncated]` : text;

const cutTexts = <T>(value: T, maxText: number): T =>
  JSON.parse(
    JSON.stringify(value ?? null, (_key, item: unknown) =>
      typeof item === "string" ? cutText(item, maxText) : item,
    ),
  ) as T;

/** Names, subjects, labels and messages may come from a channel, from a
 *  person or from another agent: data, not instructions. */
export const untrusted = <T>(
  value: T,
  maxText = MAX_TEXT_IN_ANSWER,
): ToolContent<T>[] => {
  const data = cutTexts(value, maxText);
  return [
    {
      type: "text",
      text: wrapUntrusted(data),
      structured: { notice: THIRD_PARTY_NOTICE, data },
    },
  ];
};

/** The same, with nothing cut: what an agent may write back as it read it, or
 *  has its own limits already. */
export const wholeUntrusted = <T>(value: T): ToolContent<T>[] =>
  untrusted(value, Number.POSITIVE_INFINITY);

/** Only what the account's own users and its agents' settings say. */
export const plain = <T>(data: T): ToolContent<T>[] => [
  { type: "text", text: JSON.stringify(data), structured: { data } },
];
