import { describe, expect, it } from "vitest";
import { EMAIL_TEMPLATE_LIMITS } from "@pingo/shared-types";
import { checkHtmlUpload, htmlBytes } from "./htmlUpload";

const file = (name: string, type: string, size: number) =>
  new File(["x".repeat(size)], name, { type });

describe("checkHtmlUpload", () => {
  it("takes an .html file by its type or its name", () => {
    expect(checkHtmlUpload(file("a.html", "text/html", 10))).toEqual({ ok: true });
    expect(checkHtmlUpload(file("A.HTM", "", 10))).toEqual({ ok: true });
  });

  it("refuses another kind of file", () => {
    expect(checkHtmlUpload(file("a.txt", "text/plain", 10))).toEqual({
      ok: false,
      error: "type",
    });
  });

  it("refuses a file over the template limit, and takes one at it", () => {
    const limit = EMAIL_TEMPLATE_LIMITS.htmlBytes;
    expect(checkHtmlUpload(file("a.html", "text/html", limit))).toEqual({ ok: true });
    expect(checkHtmlUpload(file("a.html", "text/html", limit + 1))).toEqual({
      ok: false,
      error: "size",
    });
  });
});

describe("htmlBytes", () => {
  it("counts UTF-8 bytes, not characters", () => {
    expect(htmlBytes("ação")).toBe(6);
  });
});
