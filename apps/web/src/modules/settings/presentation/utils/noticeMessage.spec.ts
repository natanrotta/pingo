import { describe, expect, it } from "vitest";
import {
  appendNoticeVariable,
  missingNoticeVariables,
  normalizeNoticeWord,
} from "./noticeMessage";

describe("missingNoticeVariables", () => {
  it("lists the required variables the message lacks, in their order", () => {
    expect(missingNoticeVariables("{agente} pede: {contexto}")).toEqual([
      "sim",
      "nao",
    ]);
    expect(missingNoticeVariables("{contexto} {sim} {nao}")).toEqual([]);
  });

  it("does not take a word for its variable", () => {
    expect(missingNoticeVariables("contexto sim nao")).toEqual([
      "contexto",
      "sim",
      "nao",
    ]);
  });
});

describe("appendNoticeVariable", () => {
  it("puts it at the end, apart from the last word", () => {
    expect(appendNoticeVariable("Veja", "link")).toBe("Veja {link}");
  });

  it("adds no space to an empty message or after a break", () => {
    expect(appendNoticeVariable("", "agente")).toBe("{agente}");
    expect(appendNoticeVariable("Oi\n", "agente")).toBe("Oi\n{agente}");
  });
});

describe("normalizeNoticeWord", () => {
  it("upper-cases and cuts at the limit", () => {
    expect(normalizeNoticeWord("sim")).toBe("SIM");
    expect(normalizeNoticeWord("não")).toBe("NÃO");
    expect(normalizeNoticeWord("a".repeat(20))).toBe("A".repeat(12));
  });
});
