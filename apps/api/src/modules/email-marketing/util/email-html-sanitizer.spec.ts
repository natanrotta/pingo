import { ErrorCodes } from "@shared/error/error-codes";
import {
  MAX_EMAIL_HTML_DEPTH,
  MAX_EMAIL_HTML_ELEMENTS,
  sanitizeEmailHtml,
} from "./email-html-sanitizer";

const refusal = (html: string) => {
  try {
    sanitizeEmailHtml(html);
  } catch (error) {
    return error;
  }
  return null;
};

describe("sanitizeEmailHtml", () => {
  it.each([
    ["script", "<p>a</p><script>alert(1)</script>"],
    ["SCRIPT in caps", "<p>a</p><SCRIPT SRC=//x.com/a.js></SCRIPT>"],
    ["iframe", '<p>a</p><iframe src="https://x.com"></iframe>'],
    ["object", '<p>a</p><object data="x.swf"></object>'],
    ["embed", '<p>a</p><embed src="x.swf">'],
    ["form", '<p>a</p><form action="https://x.com"><input name="p"></form>'],
    ["svg", "<p>a</p><svg><script>alert(1)</script></svg>"],
    ["math", "<p>a</p><math><mi>x</mi></math>"],
    ["base", '<p>a</p><base href="https://x.com/">'],
    ["xmp", "<p>a</p><xmp><img src=x onerror=alert(1)></xmp>"],
    ["plaintext", "<p>a</p><plaintext><img src=x onerror=alert(1)>"],
    ["noembed", "<p>a</p><noembed><img src=x onerror=alert(1)></noembed>"],
    ["noframes", "<p>a</p><noframes><img src=x onerror=alert(1)></noframes>"],
    ["listing", "<p>a</p><listing><img src=x onerror=alert(1)></listing>"],
  ])("drops %s with what is inside", (_label, html) => {
    expect(sanitizeEmailHtml(html)).toBe("<p>a</p>");
  });

  it.each([
    ['<img src="x.png" onerror="alert(1)">', '<img src="x.png">'],
    ['<a href="#" ONCLICK="x()">a</a>', '<a href="#">a</a>'],
    [
      '<body onload="x()"><p>a</p></body>',
      "<html><head></head><body><p>a</p></body></html>",
    ],
    ['<div onmouseover = "x()">a</div>', "<div>a</div>"],
  ])("drops every on* attribute: %s", (html, expected) => {
    expect(sanitizeEmailHtml(html)).toBe(expected);
  });

  it.each([
    '<a href="javascript:alert(1)">a</a>',
    '<a href="JaVaScRiPt:alert(1)">a</a>',
    '<a href=" &#106;avascript:alert(1)">a</a>',
    '<a href="java\tscript:alert(1)">a</a>',
    '<a href="vbscript:msgbox(1)">a</a>',
    '<a href="data:text/html,<script>alert(1)</script>">a</a>',
    '<a href="data:image/png;base64,AAAA">a</a>',
  ])("drops a link that runs code or opens data: %s", (html) => {
    expect(sanitizeEmailHtml(html)).toBe("<a>a</a>");
  });

  it("keeps an inline image, but not another inline type", () => {
    expect(sanitizeEmailHtml('<img src="data:image/png;base64,AAAA">')).toBe(
      '<img src="data:image/png;base64,AAAA">',
    );
    expect(sanitizeEmailHtml('<img src="data:text/html;base64,AAAA">')).toBe(
      "<img>",
    );
    expect(sanitizeEmailHtml('<img srcset="a.png 1x, javascript:x 2x">')).toBe(
      "<img>",
    );
  });

  it("drops CSS that runs code, in a style attribute or a style element", () => {
    expect(
      sanitizeEmailHtml('<div style="width: expression(alert(1))">a</div>'),
    ).toBe("<div>a</div>");
    expect(
      sanitizeEmailHtml(
        '<div style="background:url(java\\73 cript:alert(1))">a</div>',
      ),
    ).toBe("<div>a</div>");
    expect(
      sanitizeEmailHtml("<style>p{x:expr/**/ession(1)}</style><p>a</p>"),
    ).toBe("<p>a</p>");
  });

  it("drops a refresh, a link that is not a stylesheet, and a comment that hides markup", () => {
    expect(
      sanitizeEmailHtml(
        '<meta http-equiv="refresh" content="0;url=https://x.com"><p>a</p>',
      ),
    ).toBe("<p>a</p>");
    expect(sanitizeEmailHtml('<link rel="import" href="x.html"><p>a</p>')).toBe(
      "<p>a</p>",
    );
    expect(
      sanitizeEmailHtml(
        "<!--[if mso]><script>x()</script><![endif]--><p>a</p>",
      ),
    ).toBe("<p>a</p>");
  });

  it.each([
    "<!--[if mso]><img/onerror=alert(1) src=x><![endif]--><p>a</p>",
    '<!--[if mso]><img src=x"onerror=alert(1)><![endif]--><p>a</p>',
    "<!--[if mso]><xmp><![endif]--><p>a</p>",
  ])("drops a conditional comment that hides a handler: %s", (html) => {
    expect(sanitizeEmailHtml(html)).toBe("<p>a</p>");
  });

  it("drops a plain comment, which no client shows", () => {
    expect(sanitizeEmailHtml("<!-- note --><p>a</p>")).toBe("<p>a</p>");
  });

  it("refuses HTML nested deeper than any e-mail with a 422, never a crash", () => {
    const deep = "<div>".repeat(MAX_EMAIL_HTML_DEPTH + 5) + "a";
    expect(refusal(deep)).toMatchObject({
      statusCode: 422,
      code: ErrorCodes.EMAIL_TEMPLATE_HTML_REFUSED,
      details: { reason: "too_deep" },
    });
    // Caught before parsing: these shapes cost the parser seconds.
    for (const unit of ["<div>", "<i><div>", "<font>x</p>", "<a>"]) {
      const started = Date.now();
      expect(refusal(unit.repeat(60_000))).toMatchObject({
        details: { reason: "too_deep" },
      });
      expect(Date.now() - started).toBeLessThan(1_000);
    }
    expect(() => sanitizeEmailHtml("<div>".repeat(100) + "a")).not.toThrow();
  });

  it("refuses more elements than any e-mail before parsing them", () => {
    expect(refusal("<p>a".repeat(MAX_EMAIL_HTML_ELEMENTS + 1))).toMatchObject({
      details: { reason: "too_many_elements" },
    });
    expect(() =>
      sanitizeEmailHtml("<td>a</td>".repeat(MAX_EMAIL_HTML_ELEMENTS)),
    ).not.toThrow();
  });

  it.each([
    ['<a href="java{{nome}}">a</a>', "variable_in_url"],
    ['<a href="{{nome}}">a</a>', "variable_in_url"],
    ['<a href="https://x.com/?n={{ email }}">a</a>', "variable_in_url"],
    ['<img src="{{primeiro_nome}}.png">', "variable_in_url"],
    ['<td background="{{nome}}">a</td>', "variable_in_url"],
    ["<p title={{nome}}>a</p>", "variable_unquoted"],
    ['<p style="color:{{nome}}">a</p>', "variable_in_style"],
    ["<style>p{content:'{{nome}}'}</style><p>a</p>", "variable_in_style"],
  ])(
    "refuses a variable where the contact's data would not stay text: %s",
    (html, reason) => {
      expect(refusal(html)).toMatchObject({
        statusCode: 422,
        code: ErrorCodes.EMAIL_TEMPLATE_HTML_REFUSED,
        details: { reason },
      });
    },
  );

  it("takes {{descadastro}} leading a link, and refuses it inside one", () => {
    const html = '<a href="{{descadastro}}">sair</a>';
    expect(sanitizeEmailHtml(html)).toBe(html);
    expect(
      refusal('<a href="https://x.com/{{descadastro}}">a</a>'),
    ).toMatchObject({ details: { reason: "variable_in_url" } });
  });

  it("takes a variable in text, in a quoted attribute, and {{cta_url}} leading a link", () => {
    const html =
      '<p title="Oi {{nome}}">Oi {{primeiro_nome}}</p>' +
      '<a href="{{cta_url}}">a</a><a href="{{ cta_url }}#x">b</a>';
    expect(sanitizeEmailHtml(html)).toBe(
      html.replace("{{ cta_url }}", "{{ cta_url }}"),
    );
  });

  it("keeps e-mail HTML as it is: tables, styles, fonts, conditional comments and variables", () => {
    const html =
      '<!DOCTYPE html><html><head><meta charset="utf-8">' +
      '<link rel="stylesheet" href="https://fonts.googleapis.com/css?family=Inter">' +
      "<style>.btn{background:#6d28d9;color:#fff}</style></head>" +
      '<body style="margin:0"><!--[if mso]><table><tr><td><![endif]-->' +
      '<table role="presentation" width="100%" cellpadding="0" bgcolor="#ffffff" align="center">' +
      '<tbody><tr><td valign="top" style="padding:24px;font-family:Arial">' +
      '<img src="cid:logo" alt="Logo" width="120">' +
      "<p>Oi {{primeiro_nome}}</p>" +
      '<a class="btn" href="{{cta_url}}" target="_blank">Agendar</a> ' +
      '<a href="mailto:oi@cuidda.digital">e-mail</a> <a href="tel:+5548">tel</a>' +
      "</td></tr></tbody></table><!--[if mso]></td></tr></table><![endif]-->" +
      "</body></html>";
    expect(sanitizeEmailHtml(html)).toBe(html);
  });

  it("gives the same HTML when it is saved again", () => {
    const once = sanitizeEmailHtml(
      '<p onclick="x">a<script>b</script><a href="javascript:x">c</a></p>',
    );
    expect(sanitizeEmailHtml(once)).toBe(once);
    expect(once).toBe("<p>a<a>c</a></p>");
  });

  it.each([
    ["<a", "<a"],
    ["<p<p", "<p"],
    ["<a b=", "<a b="],
    ['<a b="', '<a b="'],
  ])("takes linear time on tags that never close: %s", (_label, unit) => {
    const html = unit.repeat(256 * 1024);
    const started = performance.now();
    try {
      sanitizeEmailHtml(html);
    } catch {
      // A refusal is fine; a slow answer is not.
    }
    expect(performance.now() - started).toBeLessThan(200);
  });

  it.each([
    '<!--[if mso]><a href="{{nome}}">a</a><![endif]--><p>a</p>',
    "<!--[if mso]><p title={{nome}}>a</p><![endif]--><p>a</p>",
    "<!--[if mso]>{{nome}}<![endif]--><p>a</p>",
  ])("refuses a variable inside a conditional comment: %s", (html) => {
    expect(refusal(html)).toMatchObject({
      statusCode: 422,
      code: ErrorCodes.EMAIL_TEMPLATE_HTML_REFUSED,
      details: { reason: "variable_in_comment" },
    });
  });

  it.each([
    '<!--[if mso]><a href="data:text/html,x">a</a><![endif]--><p>a</p>',
    '<!--[if mso]><a href="DATA : text/html,x">a</a><![endif]--><p>a</p>',
    '<!--[if mso]><a href="&#106;avascript:x">a</a><![endif]--><p>a</p>',
    '<!--[if mso]><a href="java&#9;script:x">a</a><![endif]--><p>a</p>',
  ])(
    "drops a conditional comment with a link that runs code or opens data: %s",
    (html) => {
      expect(sanitizeEmailHtml(html)).toBe("<p>a</p>");
    },
  );

  it("keeps a conditional comment with an inline image", () => {
    const html =
      '<!--[if mso]><img src="data:image/png;base64,AA"><![endif]--><p>a</p>';
    expect(sanitizeEmailHtml(html)).toBe(html);
  });
});
