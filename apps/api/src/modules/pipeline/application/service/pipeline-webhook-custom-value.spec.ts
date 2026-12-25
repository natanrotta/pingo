import type { CustomFieldType } from "@pingo/shared-types";
import { readWebhookCustomValue } from "./pipeline-webhook-custom-value";

const options = [
  { id: "o1", label: "São Paulo", isArchived: false },
  { id: "o2", label: "Rio, RJ", isArchived: false },
  { id: "o3", label: "Antiga", isArchived: true },
];
const read = (type: CustomFieldType, raw: unknown) =>
  readWebhookCustomValue({ type, options }, raw);

describe("readWebhookCustomValue", () => {
  it("is null when nothing came, whatever the type", () => {
    for (const raw of [undefined, null, "", "  ", [], [null, ""]]) {
      expect(read("TEXT", raw)).toBeNull();
      expect(read("NUMBER", raw)).toBeNull();
      expect(read("MULTI_OPTION", raw)).toBeNull();
    }
  });

  it("reads a text: trimmed, a number or a boolean in words, a list joined, cut to the most", () => {
    expect(read("TEXT", " Ana ")).toBe("Ana");
    expect(read("TEXT", 42)).toBe("42");
    expect(read("TEXT", false)).toBe("false");
    expect(read("TEXT", ["a", 2])).toBe("a, 2");
    expect(read("TEXT", "x".repeat(6_000))).toHaveLength(5_000);
    expect(read("TEXT", { a: 1 })).toBeUndefined();
  });

  it("takes out what the database refuses: a NUL and half of a character", () => {
    expect(read("TEXT", "a\u0000b\ud83d")).toBe("ab");
    expect(read("TEXT", `${"x".repeat(4_999)}😀`)).toBe("x".repeat(4_999));
    expect(read("TEXT", "Oi 😀")).toBe("Oi 😀");
    expect(read("TEXT", "\u0000")).toBeUndefined();
  });

  it("cuts a long formatted text so that its marks fit too", () => {
    const html = read("RICH_TEXT", "a & b\n".repeat(5_000)) as string;
    expect(html.length).toBeLessThanOrEqual(20_000);
    expect(html.length).toBeGreaterThan(15_000);
    expect(html.endsWith("</p>")).toBe(true);
  });

  it("escapes what comes for a formatted text: it is never HTML", () => {
    expect(read("RICH_TEXT", '<img src=x onerror="a()">\nfim & tal')).toBe(
      '<p>&lt;img src=x onerror="a()"&gt;</p><p>fim &amp; tal</p>',
    );
  });

  it.each([
    [10, 10],
    [-1.5, -1.5],
    ["10", 10],
    ["1234.56", 1234.56],
    ["1.234,56", 1234.56],
    ["1,234.56", 1234.56],
    ["1.500", 1500],
    ["1.234.567", 1234567],
    ["1,234,567", 1234567],
    ["2,5", 2.5],
    ["1,234", undefined],
    ["0.125", 0.125],
    ["0,125", 0.125],
    ["0.500", 0.5],
    ["1 500,50", 1500.5],
    ["10 20", undefined],
    ["1.5,000,000", undefined],
    ["1".repeat(60_000), undefined],
    ["1.2.3", undefined],
    ["12 anos", undefined],
    [Infinity, undefined],
    [true, undefined],
  ])("reads the number %j as %j", (raw, expected) => {
    expect(read("NUMBER", raw)).toBe(expected);
  });

  it.each([
    [149.9, 14990],
    [1500, 150000],
    ["R$ 1.500,00", 150000],
    ["R$ 1.500", 150000],
    ["19.99", 1999],
    [-5, undefined],
    ["grátis", undefined],
  ])("reads the amount %j in reais as %j cents", (raw, expected) => {
    expect(read("MONETARY", raw)).toBe(expected);
  });

  it("puts a phone in E.164", () => {
    expect(read("PHONE", "(48) 99102-3381")).toBe("+5548991023381");
    expect(read("PHONE", "123")).toBeUndefined();
  });

  it.each([
    ["2026-01-31", "2026-01-31"],
    ["2026-01-31T23:59:00-03:00", "2026-01-31"],
    ["31/01/2026", "2026-01-31"],
    ["1/2/2026 10:00", "2026-02-01"],
    ["31/02/2026", undefined],
    ["01/31/2026", undefined],
    ["31/01/26", undefined],
    [1769817600, undefined],
  ])("reads the day %j as %j", (raw, expected) => {
    expect(read("DATE", raw)).toBe(expected);
  });

  it.each([
    ["14:30", "14:30"],
    ["9:05:10", "09:05"],
    ["9h", "09:00"],
    ["9h30", "09:30"],
    ["2:30 PM", "14:30"],
    ["12:15 a.m.", "00:15"],
    ["2026-01-31T14:30:00Z", "14:30"],
    ["31/01/2026 14:30", "14:30"],
    ["11:00 - 1:00 pm", "11:00"],
    ["25:00", undefined],
    ["cedo", undefined],
  ])("reads the hour %j as %j", (raw, expected) => {
    expect(read("HOUR", raw)).toBe(expected);
  });

  it("finds an option by its label, whatever the case and the accents, or by its id", () => {
    expect(read("OPTION", " sao paulo ")).toBe("o1");
    expect(read("OPTION", "Rio, RJ")).toBe("o2");
    expect(read("OPTION", ["São Paulo"])).toBe("o1");
    expect(read("OPTION", "o2")).toBe("o2");
    expect(read("OPTION", "Antiga")).toBeUndefined();
    expect(read("OPTION", ["São Paulo", "Rio, RJ"])).toBeUndefined();
  });

  it("takes several options from a list or from a text, all of them the field's", () => {
    expect(read("MULTI_OPTION", ["rio, rj", "SÃO PAULO"])).toEqual([
      "o1",
      "o2",
    ]);
    expect(read("MULTI_OPTION", "São Paulo")).toEqual(["o1"]);
    expect(read("MULTI_OPTION", "São Paulo; o2")).toEqual(["o1", "o2"]);
    expect(read("MULTI_OPTION", ["São Paulo", "Outra"])).toBeUndefined();
  });
});
