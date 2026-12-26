import {
  ACCOUNT_EVENT_KINDS,
  type AccountEventKind,
  accountEventKind,
  type AccountEventType,
} from "@pingo/shared-types";

/** The events by what they are about, in the order of the catalogue. */
export const groupEvents = <Type extends AccountEventType>(
  types: readonly Type[],
): { kind: AccountEventKind; types: Type[] }[] =>
  ACCOUNT_EVENT_KINDS.map((kind) => ({
    kind,
    types: types.filter((type) => accountEventKind(type) === kind),
  })).filter(({ types: ofKind }) => ofKind.length > 0);
