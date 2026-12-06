import {
  isSafeRenderedUrl,
  renderEmailTemplate,
  withEmailUtm,
} from "@pingo/shared-types";

/** The renderer lives in `@pingo/shared-types`, so the dashboard's preview and
 *  the e-mail that leaves are the same. */
describe("renderEmailTemplate", () => {
  const template = {
    subject: "Oi {{primeiro_nome}}, {{ nome }}",
    preheader: null,
    ctaUrl: "https://cuidda.digital/agenda?ref=x",
    html: '<p>{{nome}} ({{email}})</p><a href="{{cta_url}}">Ir</a> {{outra}}',
  };
  const ana = { name: "Ana <b>Souza</b> & Cia", email: "ana@x.com" };

  it("fills the variables, escaped in the HTML only, and leaves an unknown one", () => {
    expect(renderEmailTemplate(template, ana, "teste")).toEqual({
      subject: "Oi Ana, Ana <b>Souza</b> & Cia",
      html:
        "<p>Ana &lt;b&gt;Souza&lt;/b&gt; &amp; Cia (ana@x.com)</p>" +
        '<a href="https://cuidda.digital/agenda?ref=x&amp;utm_source=pingo&amp;utm_medium=email&amp;utm_campaign=teste">Ir</a> {{outra}}',
    });
  });

  it("puts the preheader first in the body, hidden and escaped", () => {
    const { html } = renderEmailTemplate(
      {
        ...template,
        preheader: "Para {{primeiro_nome}} <hoje>",
        html: '<html><body class="x"><p>a</p></body></html>',
      },
      ana,
      "teste",
    );
    expect(html).toMatch(
      /^<html><body class="x"><div style="display:none;[^"]*">Para Ana &lt;hoje&gt;<\/div><p>a<\/p>/,
    );
  });

  it("puts the preheader before a piece of HTML", () => {
    const { html } = renderEmailTemplate(
      { ...template, preheader: "Veja", html: "<p>a</p>" },
      ana,
      "teste",
    );
    expect(html).toMatch(
      /^<div style="display:none;[^"]*">Veja<\/div><p>a<\/p>$/,
    );
  });
});

describe("renderEmailTemplate, links (the second lock after the save check)", () => {
  const render = (html: string, name = "Ana", ctaUrl = "https://x.com/") =>
    renderEmailTemplate(
      { subject: "s", preheader: null, ctaUrl, html },
      { name, email: "ana@x.com" },
      "t",
    ).html;

  it("turns a link a variable made unsafe into #", () => {
    expect(render('<a href="java{{nome}}">a</a>', "script:alert(1)")).toBe(
      '<a href="#">a</a>',
    );
    expect(render('<a href="{{nome}}">a</a>', "javascript:alert(1)")).toBe(
      '<a href="#">a</a>',
    );
    expect(render("<img src='{{nome}}'>", "data:text/html,x")).toBe(
      "<img src='#'>",
    );
    // A cta_url that is not http(s) (it never is: the DTO refuses it).
    expect(
      render('<a href="{{cta_url}}">a</a>', "Ana", "javascript:alert(1)"),
    ).toBe('<a href="#">a</a>');
  });

  it("keeps a link a variable leaves http(s), mailto, tel or an anchor", () => {
    expect(render('<a href="{{cta_url}}">a</a>')).toBe(
      '<a href="https://x.com/?utm_source=pingo&amp;utm_medium=email&amp;utm_campaign=t">a</a>',
    );
    expect(render('<a href="mailto:{{email}}">a</a>')).toBe(
      '<a href="mailto:ana@x.com">a</a>',
    );
    expect(render('<p title="{{nome}}">{{nome}}</p>', 'A"B')).toBe(
      '<p title="A&quot;B">A&quot;B</p>',
    );
  });

  it("reads a scheme the way a browser does", () => {
    expect(isSafeRenderedUrl("&#106;avascript:x")).toBe(false);
    expect(isSafeRenderedUrl(" java\tscript:x")).toBe(false);
    expect(isSafeRenderedUrl("HTTPS://x.com")).toBe(true);
    expect(isSafeRenderedUrl("#top")).toBe(true);
    expect(isSafeRenderedUrl("tel:+55")).toBe(true);
  });
});

describe("renderEmailTemplate, names that are not variables", () => {
  it.each([
    "constructor",
    "__proto__",
    "toString",
    "hasOwnProperty",
    "valueOf",
  ])(
    "leaves {{%s}} as it is in the subject, the preheader and the HTML",
    (name) => {
      const token = `{{${name}}}`;
      const { subject, html } = renderEmailTemplate(
        {
          subject: `Oi ${token}`,
          preheader: `Veja ${token}`,
          ctaUrl: "https://x.com/",
          html: `<p title="${token}">${token}</p><a href="https://x.com/${token}">a</a>`,
        },
        { name: "Ana", email: "ana@x.com" },
        "t",
      );
      expect(subject).toBe(`Oi ${token}`);
      expect(html).toContain(`>Veja ${token}</div>`);
      expect(html).toContain(`<p title="${token}">${token}</p>`);
      expect(html).toContain(`<a href="https://x.com/${token}">a</a>`);
      expect(html).not.toContain("[object");
    },
  );
});

describe("renderEmailTemplate: unsubscribe and contact values", () => {
  const template = {
    subject: "Oi {{primeiro_nome}}",
    preheader: null,
    ctaUrl: "https://x.com/",
    html: "<html><body><p>Oi</p></body></html>",
  };
  const ana = { name: "Ana", email: "ana@x.com" };

  it("adds a footer with the link before </body> when the template has no {{descadastro}}", () => {
    const { html } = renderEmailTemplate(template, ana, "t", {
      unsubscribeUrl: "https://api.x/api/email/unsubscribe/r.sig",
    });
    expect(html).toMatch(
      /<p>Oi<\/p><div [^>]*>Não quer mais receber estes e-mails\? <a href="https:\/\/api\.x\/api\/email\/unsubscribe\/r\.sig"[^>]*>Descadastre-se<\/a><\/div><\/body>/,
    );
  });

  it("fills {{descadastro}} where the template put it, with no footer", () => {
    const { html } = renderEmailTemplate(
      { ...template, html: '<p><a href="{{descadastro}}">sair</a></p>' },
      ana,
      "t",
      { unsubscribeUrl: "https://api.x/u/1" },
    );
    expect(html).toBe('<p><a href="https://api.x/u/1">sair</a></p>');
  });

  it("adds no footer without a link (the editor's preview)", () => {
    expect(renderEmailTemplate(template, ana, "t").html).toBe(template.html);
  });

  it("strips control and bidi characters of the contact and collapses blanks in the subject", () => {
    const { subject } = renderEmailTemplate(
      { ...template, subject: "{{nome}} · {{email}}" },
      { name: " Ana\r\nBcc: x@y.com\u202e  Silva\u0000 ", email: "a@x.com\n" },
      "t",
    );
    expect(subject).toBe("Ana Bcc: x@y.com Silva · a@x.com");
    for (const char of ["\r", "\n", "\u202e", "\u0000"]) {
      expect(subject).not.toContain(char);
    }
  });
});

describe("withEmailUtm", () => {
  it("adds Pingo's UTM and keeps the rest of the query", () => {
    expect(withEmailUtm("https://x.com/a?b=1#c", "promo-1")).toBe(
      "https://x.com/a?b=1&utm_source=pingo&utm_medium=email&utm_campaign=promo-1#c",
    );
  });

  it("replaces a UTM the link already had", () => {
    expect(withEmailUtm("https://x.com/?utm_source=old", "t")).toBe(
      "https://x.com/?utm_source=pingo&utm_medium=email&utm_campaign=t",
    );
  });
});
