export interface Insertion {
  value: string;
  /** Where the cursor goes: right after what was inserted. */
  cursor: number;
}

/** `text` written over the selection `[start, end)` of `value` (at the cursor
 *  when nothing is selected); out-of-range positions are clamped, so a field
 *  that never had focus gets it at the end. */
export function insertAtCursor(
  value: string,
  text: string,
  start: number | null | undefined,
  end: number | null | undefined = start,
): Insertion {
  const from = clamp(start ?? value.length, value.length);
  const to = Math.max(from, clamp(end ?? from, value.length));
  return {
    value: value.slice(0, from) + text + value.slice(to),
    cursor: from + text.length,
  };
}

const clamp = (position: number, length: number) =>
  Math.min(Math.max(0, position), length);

/** `{{nome}}` for the variable `nome`. */
export const variableToken = (variable: string) => `{{${variable}}}`;
