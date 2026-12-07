import { InternalError } from "@shared/error";

/**
 * The position of a deal in its stage: a fractional key, so a deal goes
 * between two others without touching them. A key is an integer part (its
 * first character says how long it is) and a fraction, both in base 62 in
 * ASCII order, so JavaScript's `<` and Postgres' `COLLATE "C"` sort keys the
 * same way. Keys at the ends grow slowly (the integer part counts up or down);
 * keys put over and over in one gap grow one character every few moves, and a
 * stage whose key passes `MAX_DEAL_POSITION_LENGTH` is renumbered.
 */
const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const ZERO = DIGITS[0] as string;
const LAST = DIGITS[DIGITS.length - 1] as string;
/** The smallest integer part: nothing goes before it but a fraction. */
const SMALLEST_INTEGER = `A${ZERO.repeat(26)}`;

export const MAX_DEAL_POSITION_LENGTH = 64;

const invalid = (why: string): InternalError =>
  new InternalError(`Invalid deal position: ${why}`);

const digitAt = (value: string, index: number): string => value[index] ?? ZERO;

/** A fraction strictly between `a` and `b` (`b` null: up to 1). */
function midpoint(a: string, b: string | null): string {
  if (b !== null && a >= b) throw invalid("the bounds are out of order");
  if (a.endsWith(ZERO) || (b !== null && b.endsWith(ZERO))) {
    throw invalid("a fraction ends in zero");
  }
  if (b !== null) {
    let shared = 0;
    while (digitAt(a, shared) === b[shared]) shared++;
    if (shared > 0) {
      return b.slice(0, shared) + midpoint(a.slice(shared), b.slice(shared));
    }
  }
  const low = a ? DIGITS.indexOf(a[0] as string) : 0;
  const high = b !== null ? DIGITS.indexOf(b[0] as string) : DIGITS.length;
  if (high - low > 1) return DIGITS[Math.round((low + high) / 2)] as string;
  if (b !== null && b.length > 1) return b.slice(0, 1);
  return (DIGITS[low] as string) + midpoint(a.slice(1), null);
}

function integerLength(head: string): number {
  if (head >= "a" && head <= "z") return head.charCodeAt(0) - 97 + 2;
  if (head >= "A" && head <= "Z") return 90 - head.charCodeAt(0) + 2;
  throw invalid("unknown integer head");
}

function integerPart(key: string): string {
  const length = integerLength(key[0] as string);
  if (length > key.length) throw invalid("the integer part is cut");
  return key.slice(0, length);
}

function assertKey(key: string): void {
  if (key === SMALLEST_INTEGER) throw invalid("the smallest integer");
  for (const char of key) if (!DIGITS.includes(char)) throw invalid("digit");
  if (key.slice(integerPart(key).length).endsWith(ZERO)) {
    throw invalid("a fraction ends in zero");
  }
}

/** The next integer part, or null past the largest one. */
function increment(integer: string): string | null {
  const [head, ...digits] = integer.split("") as [string, ...string[]];
  let carry = true;
  for (let i = digits.length - 1; carry && i >= 0; i--) {
    const next = DIGITS.indexOf(digits[i] as string) + 1;
    carry = next === DIGITS.length;
    digits[i] = carry ? ZERO : (DIGITS[next] as string);
  }
  if (!carry) return head + digits.join("");
  if (head === "Z") return `a${ZERO}`;
  if (head === "z") return null;
  const nextHead = String.fromCharCode(head.charCodeAt(0) + 1);
  if (nextHead > "a") digits.push(ZERO);
  else digits.pop();
  return nextHead + digits.join("");
}

/** The previous integer part, or null before the smallest one. */
function decrement(integer: string): string | null {
  const [head, ...digits] = integer.split("") as [string, ...string[]];
  let borrow = true;
  for (let i = digits.length - 1; borrow && i >= 0; i--) {
    const previous = DIGITS.indexOf(digits[i] as string) - 1;
    borrow = previous === -1;
    digits[i] = borrow ? LAST : (DIGITS[previous] as string);
  }
  if (!borrow) {
    const previous = head + digits.join("");
    return previous === SMALLEST_INTEGER ? null : previous;
  }
  if (head === "a") return `Z${LAST}`;
  if (head === "A") return null;
  const previousHead = String.fromCharCode(head.charCodeAt(0) - 1);
  if (previousHead < "Z") digits.push(LAST);
  else digits.pop();
  return previousHead + digits.join("");
}

/** A key after `before` and before `after`; null is the end of that side. */
export function positionBetween(
  before: string | null,
  after: string | null,
): string {
  if (before !== null) assertKey(before);
  if (after !== null) assertKey(after);
  if (before !== null && after !== null && before >= after) {
    throw invalid("the bounds are out of order");
  }
  if (before === null) {
    if (after === null) return `a${ZERO}`;
    const integer = integerPart(after);
    const fraction = after.slice(integer.length);
    if (integer === SMALLEST_INTEGER) return integer + midpoint("", fraction);
    if (integer < after) return integer;
    const previous = decrement(integer);
    if (previous === null) throw invalid("no key before the first one");
    return previous;
  }
  const integer = integerPart(before);
  const fraction = before.slice(integer.length);
  if (after === null) {
    return increment(integer) ?? integer + midpoint(fraction, null);
  }
  const afterInteger = integerPart(after);
  if (integer === afterInteger) {
    return integer + midpoint(fraction, after.slice(afterInteger.length));
  }
  const next = increment(integer);
  if (next === null) throw invalid("no key after the last one");
  return next < after ? next : integer + midpoint(fraction, null);
}

/** `count` keys in order between `before` and `after`, spread evenly when
 *  both sides are bounded. */
export function positionsBetween(
  before: string | null,
  after: string | null,
  count: number,
): string[] {
  if (count <= 0) return [];
  if (count === 1) return [positionBetween(before, after)];
  if (after === null) {
    const keys = [positionBetween(before, null)];
    while (keys.length < count) {
      keys.push(positionBetween(keys[keys.length - 1] as string, null));
    }
    return keys;
  }
  if (before === null) {
    const keys = [positionBetween(null, after)];
    while (keys.length < count)
      keys.unshift(positionBetween(null, keys[0] as string));
    return keys;
  }
  const half = Math.floor(count / 2);
  const middle = positionBetween(before, after);
  return [
    ...positionsBetween(before, middle, half),
    middle,
    ...positionsBetween(middle, after, count - half - 1),
  ];
}

/** A key this long means its stage is renumbered with `positionsBetween(null,
 *  null, n)` in the same transaction. */
export const isPositionTooLong = (position: string): boolean =>
  position.length > MAX_DEAL_POSITION_LENGTH;
