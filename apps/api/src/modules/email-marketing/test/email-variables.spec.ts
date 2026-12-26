import {
  emailTemplateRefusal,
  emailVariableProblems,
  emailVariablesOf,
  missingEmailVariables,
  renderEmailHtml,
  renderEmailSubject,
} from "@pingo/shared-types";

const ANA = {
  name: "Ana Souza",
  email: "ana+x@x.com",
  phone: "+5511999990000",
};
const NOBODY = { name: "+55 11 9999", email: "n@x.com", phone: null };

describe("e-mail variables", () => {
  it("fill the subject on one line, or use the fallback", () => {
    const subject = 'Oi, {{ contato.primeiro_nome | "d\'água" }}!';
    expect(renderEmailSubject(subject, ANA)).toBe("Oi, Ana!");
    // A number the channel gave is not a name.
    expect(renderEmailSubject(subject, NOBODY)).toBe("Oi, d'água!");
    expect(
      renderEmailSubject("{{contato.nome}}", {
        ...ANA,
        name: "Ana\r\nBcc: x@x.com\u202e",
      }),
    ).toBe("Ana Bcc: x@x.com");
  });

  it("escape in the text and encode in an address", () => {
    const hostile = { ...ANA, name: '<img src=x> "{{contato.email}}"' };
    expect(renderEmailHtml("<p>{{contato.nome}}</p>", hostile)).toBe(
      "<p>&lt;img src=x&gt; &quot;{{contato.email}}&quot;</p>",
    );
    expect(
      renderEmailHtml('<a title="{{contato.nome}}" href="{{contato.nome}}">', {
        ...ANA,
        name: 'javascript:alert(1)"',
      }),
    ).toBe(
      '<a title="javascript:alert(1)&quot;" href="javascript%3Aalert(1)%22">',
    );
    expect(
      renderEmailHtml(
        '<a href="https://x.com?e={{contato.email}}&amp;t={{contato.telefone | &quot;0&quot;}}"><a href="tel:{{contato.telefone}}"><a href="mailto:{{contato.email}}">',
        ANA,
      ),
    ).toBe(
      '<a href="https://x.com?e=ana%2Bx%40x.com&amp;t=%2B5511999990000"><a href="tel:+5511999990000"><a href="mailto:ana+x@x.com">',
    );
  });

  it("encode a fallback in an address, as the value", () => {
    const link = (fallback: string) =>
      renderEmailHtml(
        `<a href="{{contato.telefone | '${fallback}'}}">`,
        NOBODY,
      );
    expect(link("javascript:alert(1)")).toBe(
      '<a href="javascript%3Aalert(1)">',
    );
    expect(link("meu amigo &amp; cia")).toBe(
      '<a href="meu%20amigo%20%26%20cia">',
    );
  });

  it("leave as it is what they do not know", () => {
    const old = '<p>{{nome}} {{contato.telefone | "sem &amp; fone"}}</p>';
    expect(renderEmailHtml(old, NOBODY)).toBe("<p>{{nome}} sem &amp; fone</p>");
    expect(emailVariablesOf({ subject: "{{nome}}", html: old })).toEqual([
      "contato.telefone",
    ]);
  });

  it("name what a template cannot be saved with", () => {
    expect(
      emailVariableProblems(
        "{{contato.nome}} {{contato.cargo}} {{contato.nome} {{{contato.nome}}}",
      ),
    ).toEqual(["contato.cargo", "{{contato.nome}"]);
    expect(emailVariableProblems("a { b } @media x{.a{b:c}}")).toEqual([]);
    expect(emailTemplateRefusal({ html: "{{x}}" })).toEqual({
      field: "html",
      reason: "unknown",
      variables: ["x"],
    });
    expect(emailTemplateRefusal({ subject: "{{contato.nome}}" })).toEqual({
      field: "subject",
      reason: "blank_subject",
      variables: ["contato.nome"],
    });
    expect(
      emailTemplateRefusal({ subject: "{{contato.nome | 'Olá'}}" }),
    ).toBeNull();
    expect(emailTemplateRefusal({ html: "{{contato.nome}}" })).toBeNull();
  });

  it("count who has nothing, and whether every use has a fallback", () => {
    const template = {
      subject: "{{contato.nome | 'x'}} {{contato.telefone | 'y'}}",
      html: "{{contato.nome}} {{contato.email}}",
    };
    expect(missingEmailVariables(template, [ANA, NOBODY, NOBODY])).toEqual([
      { variable: "contato.nome", count: 2, hasFallback: false },
      { variable: "contato.telefone", count: 2, hasFallback: true },
    ]);
  });

  it("cost no more than the size of what is pasted", () => {
    const start = performance.now();
    for (const piece of ["{{", "{{contato.nome", '{{contato.nome | "', "<a "]) {
      const text = piece.repeat(200_000 / piece.length);
      emailVariableProblems(text);
      renderEmailHtml(text, ANA);
    }
    // The name of a tag, or of an attribute, that never ends.
    const long = "a".repeat(200_000);
    renderEmailHtml(`<p${long} title="{{contato.nome}}">x</p>`, ANA);
    renderEmailHtml(`<p ${long} title="{{contato.nome}}">x</p>`, ANA);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
