import { describe, expect, it } from "vitest";
import { differsBeyondSpacing, formatHtml } from "./htmlFormat";

describe("formatHtml", () => {
  it("puts each block on its line, indented by two spaces", () => {
    expect(formatHtml("<html><body><div><p>Oi</p></div></body></html>")).toBe(
      "<html>\n  <body>\n    <div>\n      <p>Oi</p>\n    </div>\n  </body>\n</html>",
    );
  });

  it("keeps inline elements and their text on the line", () => {
    expect(formatHtml('<p>Veja <a href="https://x.com">aqui</a> e <b>já</b>.</p>')).toBe(
      '<p>Veja <a href="https://x.com">aqui</a> e <b>já</b>.</p>',
    );
  });

  it("leaves an empty HTML as it is", () => {
    expect(formatHtml("  ")).toBe("  ");
  });
});

describe("differsBeyondSpacing", () => {
  it("ignores where the spaces and line breaks are", () => {
    expect(differsBeyondSpacing("<div>\n  <p>Oi</p>\n</div>", "<div><p>Oi</p></div>")).toBe(false);
  });

  it("sees content taken out", () => {
    expect(differsBeyondSpacing("<p>Oi</p><script>x()</script>", "<p>Oi</p>")).toBe(true);
  });
});
