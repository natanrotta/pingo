import { describe, expect, it } from "vitest";
import { isRichTextEmpty, richTextValue, sanitizeRichText } from "./richText";

describe("richText", () => {
  it("keeps the editor's marks", () => {
    const html =
      "<p><strong>Oi</strong> <em>a</em> <u>b</u> <s>c</s></p><ul><li>um</li></ul><ol><li>dois</li></ol>";
    expect(sanitizeRichText(html)).toBe(html);
  });

  it("drops scripts, styles, handlers and unknown tags, keeping their text", () => {
    expect(
      sanitizeRichText(
        '<p onclick="x()">a<script>alert(1)</script><span style="color:red">b</span></p>',
      ),
    ).toBe("<p>ab</p>");
    expect(sanitizeRichText("<b>x</b><i>y</i><div>z</div>")).toBe(
      "<strong>x</strong><em>y</em><p>z</p>",
    );
    expect(sanitizeRichText('<img src=x onerror="alert(1)">t')).toBe("t");
  });

  it("keeps a safe link, opened apart, and unwraps any other", () => {
    expect(sanitizeRichText('<a href="https://pingo.app">p</a>')).toBe(
      '<a href="https://pingo.app" target="_blank" rel="noopener noreferrer nofollow">p</a>',
    );
    expect(sanitizeRichText('<a href="javascript:alert(1)">p</a>')).toBe("p");
  });

  it("calls a text with no words empty, and sends it as null", () => {
    expect(isRichTextEmpty("<p><br></p>")).toBe(true);
    expect(isRichTextEmpty(null)).toBe(true);
    expect(richTextValue("<p> </p>")).toBeNull();
    expect(richTextValue("<p>ok</p>")).toBe("<p>ok</p>");
  });
});
