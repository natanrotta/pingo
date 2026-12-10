import type { AiActionBlock, AiActionBodyDTO } from "@pingo/shared-types";
import type { Translate } from "@modules/public-api/application/service/account-language.service";

/** How many names a list shows before "and N more". */
const NAMES_SHOWN = 10;

type Block = AiActionBlock | null;

/** What the modal draws under the title; a block with nothing in it is left
 *  out. */
export const bodyOf = (...blocks: Block[]): AiActionBodyDTO | null => {
  const kept = blocks.filter((block): block is AiActionBlock => block !== null);
  return kept.length > 0 ? { version: 1, blocks: kept } : null;
};

/** Label and value pairs; a pair with no value is left out. */
export const fields = (
  ...items: [label: string, value: string | null | undefined][]
): Block => {
  const kept = items.flatMap(([label, value]) =>
    value ? [{ label, value }] : [],
  );
  return kept.length > 0 ? { type: "fields", items: kept } : null;
};

export const text = (value: string | null | undefined): Block =>
  value ? { type: "text", text: value } : null;

/** The first names and how many are left: a person reads who, not ids. */
export const names = (t: Translate, all: string[]): Block => {
  if (all.length === 0) return null;
  const shown = all.slice(0, NAMES_SHOWN);
  const left = all.length - shown.length;
  return {
    type: "list",
    items: left > 0 ? [...shown, t("contacts.more", { count: left })] : shown,
  };
};

export const list = (items: string[]): Block =>
  items.length > 0 ? { type: "list", items } : null;
