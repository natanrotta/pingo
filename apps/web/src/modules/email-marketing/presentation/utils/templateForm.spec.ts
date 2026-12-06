import { describe, expect, it } from "vitest";
import { EMAIL_TEMPLATE_LIMITS, ErrorCodes } from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import {
  isSameDraft,
  templateFailure,
  templateInput,
  validateTemplate,
  type TemplateDraft,
} from "./templateForm";

const DRAFT: TemplateDraft = {
  name: "Boas-vindas",
  subject: "Oi {{primeiro_nome}}",
  preheader: "  ",
  ctaUrl: " https://cuidda.digital ",
  html: "<p>Oi</p>",
};

describe("validateTemplate", () => {
  it("takes a full draft", () => {
    expect(validateTemplate(DRAFT)).toEqual({});
  });

  it("asks for every field but the preheader, and an http(s) link", () => {
    expect(
      validateTemplate({ ...DRAFT, name: " ", subject: "", ctaUrl: "javascript:x", html: "" }),
    ).toEqual({
      name: "editor.errors.required",
      subject: "editor.errors.required",
      ctaUrl: "editor.errors.ctaUrl",
      html: "editor.errors.required",
    });
  });

  it("refuses HTML over the limit", () => {
    expect(
      validateTemplate({ ...DRAFT, html: "x".repeat(EMAIL_TEMPLATE_LIMITS.htmlBytes + 1) }),
    ).toEqual({ html: "editor.errors.htmlTooBig" });
  });
});

describe("templateInput", () => {
  it("trims, and a blank preheader is none", () => {
    expect(templateInput(DRAFT)).toEqual({
      name: "Boas-vindas",
      subject: "Oi {{primeiro_nome}}",
      preheader: null,
      ctaUrl: "https://cuidda.digital",
      html: "<p>Oi</p>",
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
    expect(templateFailure(refused("too_deep"))).toBe("editor.errors.refused.too_deep");
    expect(templateFailure(refused("variable_in_style"))).toBe(
      "editor.errors.refused.variable_in_style",
    );
  });

  it("has a general message for a reason it does not know, and leaves the rest to a toast", () => {
    expect(templateFailure(refused("newer"))).toBe("editor.errors.refused.other");
    expect(
      templateFailure(new AppError("x", ErrorCodes.VALIDATION_ERROR, 422)),
    ).toBeNull();
    expect(templateFailure(new Error("x"))).toBeNull();
  });
});
