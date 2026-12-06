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
  subject: " Oi {{primeiro_nome}} ",
  html: " <p>Oi</p> ",
};

describe("validateTemplate", () => {
  it("takes a full draft", () => {
    expect(validateTemplate(DRAFT)).toEqual({});
  });

  it("asks for every field", () => {
    expect(validateTemplate({ name: " ", subject: "", html: " " })).toEqual({
      name: "editor.errors.required",
      subject: "editor.errors.required",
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
  it("trims the name and the subject, and keeps the HTML as it is", () => {
    expect(templateInput(DRAFT)).toEqual({
      name: "Boas-vindas",
      subject: "Oi {{primeiro_nome}}",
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
    expect(templateFailure(refused("too_deep"))).toBe("editor.errors.refused.too_deep");
    expect(templateFailure(refused("too_many_elements"))).toBe(
      "editor.errors.refused.too_many_elements",
    );
  });

  it("has a general message for a reason it does not know, and leaves the rest to a toast", () => {
    expect(templateFailure(refused("newer"))).toBe("editor.errors.refused.other");
    // A reason an older API gave, which no longer exists.
    expect(templateFailure(refused("variable_in_url"))).toBe("editor.errors.refused.other");
    expect(
      templateFailure(new AppError("x", ErrorCodes.VALIDATION_ERROR, 422)),
    ).toBeNull();
    expect(templateFailure(new Error("x"))).toBeNull();
  });
});
