import {
  isPositionTooLong,
  MAX_DEAL_POSITION_LENGTH,
  positionBetween,
  positionsBetween,
} from "./deal-position";

/** How Postgres sorts the column (`COLLATE "C"`): byte by byte. */
const byteOrder = (a: string, b: string): number =>
  Buffer.compare(Buffer.from(a), Buffer.from(b));

const isSorted = (keys: string[]): boolean =>
  keys.every((key, i) => i === 0 || byteOrder(keys[i - 1] as string, key) < 0);

describe("deal position", () => {
  it("starts an empty stage at a0", () => {
    expect(positionBetween(null, null)).toBe("a0");
  });

  it("puts a key between, before and after others", () => {
    expect(positionBetween("a0", "a1")).toBe("a0V");
    expect(positionBetween("a0", null)).toBe("a1");
    expect(positionBetween(null, "a0")).toBe("Zz");
    expect(positionBetween("a0V", "a1")).toBe("a0l");
    const tight = positionBetween("a0001", "a001");
    expect(byteOrder("a0001", tight)).toBeLessThan(0);
    expect(byteOrder(tight, "a001")).toBeLessThan(0);
  });

  it("refuses bounds out of order and keys that are not keys", () => {
    expect(() => positionBetween("a1", "a0")).toThrow(/out of order/);
    expect(() => positionBetween("a0", "a0")).toThrow(/out of order/);
    expect(() => positionBetween("a10", null)).toThrow(/ends in zero/);
    expect(() => positionBetween("a-", null)).toThrow(/digit/);
    expect(() => positionBetween("b", null)).toThrow(/cut/);
  });

  it("keeps keys short when deals keep going to the top or the bottom", () => {
    let top = positionBetween(null, null);
    let bottom = top;
    for (let i = 0; i < 5000; i++) {
      top = positionBetween(null, top);
      bottom = positionBetween(bottom, null);
    }
    expect(top.length).toBeLessThanOrEqual(4);
    expect(bottom.length).toBeLessThanOrEqual(4);
  });

  it("sorts like Postgres after any sequence of moves", () => {
    const keys = [positionBetween(null, null)];
    let seed = 7;
    const random = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 2000; i++) {
      const at = Math.floor(random() * (keys.length + 1));
      const before = at === 0 ? null : (keys[at - 1] as string);
      const after = at === keys.length ? null : (keys[at] as string);
      keys.splice(at, 0, positionBetween(before, after));
    }
    expect(isSorted(keys)).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
    expect([...keys].sort()).toEqual(keys);
  });

  it("puts a key strictly between any two keys, byte by byte", () => {
    const keys = positionsBetween(null, null, 300);
    let seed = 11;
    const pick = (): string => {
      seed = (seed * 48271) % 2147483647;
      return keys[seed % keys.length] as string;
    };
    for (let i = 0; i < 3000; i++) {
      const [low, high] = [pick(), pick()].sort(byteOrder) as [string, string];
      if (low === high) continue;
      const key = positionBetween(low, high);
      expect(byteOrder(low, key)).toBeLessThan(0);
      expect(byteOrder(key, high)).toBeLessThan(0);
      keys.push(key);
    }
  });

  it("gives n keys in order, spread evenly inside a gap", () => {
    expect(positionsBetween(null, null, 0)).toEqual([]);
    for (const [before, after] of [
      [null, null],
      [null, "a0"],
      ["a0", null],
      ["a0", "a1"],
    ] as const) {
      const keys = positionsBetween(before, after, 500);
      expect(keys).toHaveLength(500);
      expect(isSorted([before ?? "", ...keys])).toBe(true);
      if (after !== null)
        expect(byteOrder(keys[499] as string, after)).toBeLessThan(0);
    }
    const inside = positionsBetween("a0", "a1", 500);
    expect(Math.max(...inside.map((key) => key.length))).toBeLessThanOrEqual(5);
  });

  it("says when a stage needs renumbering", () => {
    const high = "a1";
    let low = "a0";
    while (!isPositionTooLong(low)) low = positionBetween(low, high);
    expect(low.length).toBe(MAX_DEAL_POSITION_LENGTH + 1);
    const renumbered = positionsBetween(null, null, 1000);
    expect(renumbered.every((key) => !isPositionTooLong(key))).toBe(true);
  });
});
