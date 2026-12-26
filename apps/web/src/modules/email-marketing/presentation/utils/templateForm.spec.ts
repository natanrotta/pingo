import { describe, expect, it } from "vitest";
import { EMAIL_TEMPLATE_LIMITS, ErrorCodes } from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import {
  changedInput,
  isSameDraft,
  searchTemplates,
  templateFailure,
  templateInput,
  validateTemplate,
  type TemplateDraft,
} from "./templateForm";

const DRAFT: TemplateDraft = {
  name: "Boas-vindas",
  subject: " Oi {{contato.primeiro_nome}} oi ",
  html: " <p>Oi</p> ",
};

describe("validateTemplate", () => {
  it("takes a full draft", () => {
    expect(validateTemplate(DRAFT)).toEqual({});
  });

  it("asks for every field", () => {
    expect(validateTemplate({ name: " ", subject: "", html: " " })).toEqual({
      name: { key: "editor.errors.required" },
      subject: { key: "editor.errors.required" },
      html: { key: "editor.errors.required" },
    });
  });

  it("refuses HTML over the limit", () => {
    expect(
      validateTemplate({ ...DRAFT, html: "x".repeat(EMAIL_TEMPLATE_LIMITS.htmlBytes + 1) }),
    ).toEqual({ html: { key: "editor.errors.htmlTooBig" } });
  });
});

describe("validateTemplate, the variables", () => {
  it("names the ones Pingo does not know, on their field", () => {
    expect(validateTemplate({ ...DRAFT, html: "{{contato.cargo}} {{x}}" })).toEqual({
      html: {
        key: "editor.errors.variables.unknown",
        values: { variables: "contato.cargo, x" },
      },
    });
    expect(validateTemplate({ ...DRAFT, subject: "{{contato.nome}}" })).toEqual({
      subject: {
        key: "editor.errors.variables.blank_subject",
        values: { variables: "contato.nome" },
      },
    });
  });

  it("does not read what the API takes out", () => {
    const html = "<!-- {{old}} --><script>{{x}}</script><p>Oi</p>";
    expect(validateTemplate({ ...DRAFT, html })).toEqual({});
  });

  it("leaves a text that was not changed as it was saved", () => {
    const old = { ...DRAFT, html: "<p>{{x}}</p>" };
    expect(validateTemplate({ ...old, name: "Outro" }, old)).toEqual({});
    expect(changedInput({ ...old, name: " Outro " }, old)).toEqual({ name: "Outro" });
  });
});

describe("templateInput", () => {
  it("trims the name and the subject, and keeps the HTML as it is", () => {
    expect(templateInput(DRAFT)).toEqual({
      name: "Boas-vindas",
      subject: "Oi {{contato.primeiro_nome}} oi",
      html: " <p>Oi</p> ",
    });
  });
});

describe("isSameDraft", () => {
  it("compares every field", () => {
    expect(isSameDraft(DRAFT, { ...DRAFT })).toBe(true);
    expect(isSameDraft(DRAFT, { ...DRAFT, html: "<p>x</p>" })).toBe(false);
  });
});

describe("templateFailure", () => {
  const refused = (reason: unknown) =>
    new AppError("x", ErrorCodes.EMAIL_TEMPLATE_HTML_REFUSED, 422, { reason });

  it("names the reason the API gave", () => {
    expect(templateFailure(refused("too_deep"))).toEqual({ html: { key: "editor.errors.refused.too_deep" } });
    expect(templateFailure(refused("too_many_elements"))).toEqual({ html: { key: "editor.errors.refused.too_many_elements" } });
  });

  it("puts a refused variable on the field it is in", () => {
    expect(
      templateFailure(
        new AppError("x", ErrorCodes.EMAIL_TEMPLATE_VARIABLE_REFUSED, 422, {
          field: "subject",
          reason: "unknown",
          variables: ["nome"],
        }),
      ),
    ).toEqual({
      subject: { key: "editor.errors.variables.unknown", values: { variables: "nome" } },
    });
  });

  it("has a general message for a reason it does not know, and leaves the rest to a toast", () => {
    expect(templateFailure(refused("newer"))).toEqual({ html: { key: "editor.errors.refused.other" } });
    // A reason an older API gave, which no longer exists.
    expect(templateFailure(refused("variable_in_url"))).toEqual({ html: { key: "editor.errors.refused.other" } });
    expect(
      templateFailure(new AppError("x", ErrorCodes.VALIDATION_ERROR, 422)),
    ).toBeNull();
    expect(templateFailure(new Error("x"))).toBeNull();
  });
});

describe("searchTemplates", () => {
  it("finds a template by name or subject, any case", () => {
    const templates = [
      { id: "a", name: "Boas-vindas", subject: "Oi" },
      { id: "b", name: "Promo", subject: "Black Friday" },
    ] as Parameters<typeof searchTemplates>[0];
    expect(searchTemplates(templates, " ").map((t) => t.id)).toEqual(["a", "b"]);
    expect(searchTemplates(templates, "black").map((t) => t.id)).toEqual(["b"]);
    expect(searchTemplates(templates, "BOAS").map((t) => t.id)).toEqual(["a"]);
  });
});
