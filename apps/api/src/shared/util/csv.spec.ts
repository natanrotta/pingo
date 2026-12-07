import { decodeText, detectDelimiter, parseCsv } from "./csv";

describe("decodeText", () => {
  it("reads UTF-8 and drops the BOM", () => {
    const bytes = new TextEncoder().encode("﻿Nome;João");
    expect(decodeText(bytes)).toBe("Nome;João");
  });

  it("falls back to Windows-1252 when the bytes are not UTF-8", () => {
    // "João" as Excel saves it on Windows: ã is 0xE3.
    const bytes = new Uint8Array([0x4a, 0x6f, 0xe3, 0x6f]);
    expect(decodeText(bytes)).toBe("João");
  });
});

describe("detectDelimiter", () => {
  it("picks the separator the header uses most", () => {
    expect(detectDelimiter("Nome;E-mail;Telefone\na;b;c")).toBe(";");
    expect(detectDelimiter("name,email\na,b")).toBe(",");
  });

  it("ignores separators inside quotes", () => {
    expect(detectDelimiter('"a;b;c",d\n1,2')).toBe(",");
  });

  it("is a comma on a tie or a single column", () => {
    expect(detectDelimiter("email")).toBe(",");
  });
});

describe("parseCsv", () => {
  it("splits lines and cells", () => {
    expect(parseCsv("a,b\r\nc,d\n", ",")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("keeps the separator, line breaks and quotes inside a quoted cell", () => {
    expect(parseCsv('name,tags\n"Ana ""A""","vip, sp\nnew"', ",")).toEqual([
      ["name", "tags"],
      ['Ana "A"', "vip, sp\nnew"],
    ]);
  });

  it("leaves out blank lines and keeps empty cells", () => {
    expect(parseCsv("a;b\n\n;;\n1;\n", ";")).toEqual([
      ["a", "b"],
      ["1", ""],
    ]);
  });

  it("reads a last line with no line break", () => {
    expect(parseCsv("a\nb", ",")).toEqual([["a"], ["b"]]);
  });
});
