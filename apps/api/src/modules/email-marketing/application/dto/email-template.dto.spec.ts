import type { z } from "zod";
import type {
  CreateEmailTemplateRequestDTO,
  UpdateEmailTemplateRequestDTO,
} from "@pingo/shared-types";
import {
  CreateEmailTemplateDTOSchema,
  UpdateEmailTemplateDTOSchema,
} from "./email-template.dto";

const valid = {
  name: "Convite",
  subject: "Oi {{nome}}",
  ctaUrl: "https://cuidda.digital/agenda?x=1",
  html: "<p>Oi</p>",
};

describe("CreateEmailTemplateDTOSchema", () => {
  it("trims, and a blank preheader is none", () => {
    expect(
      CreateEmailTemplateDTOSchema.parse({ ...valid, name: " Convite " }),
    ).toEqual(valid);
    expect(
      CreateEmailTemplateDTOSchema.parse({ ...valid, preheader: "  " })
        .preheader,
    ).toBeNull();
    expect(
      CreateEmailTemplateDTOSchema.parse({ ...valid, preheader: " Veja " })
        .preheader,
    ).toBe("Veja");
  });

  it("takes an http link and HTML of exactly 512 KB", () => {
    const html = "é".repeat(256 * 1024);
    expect(
      CreateEmailTemplateDTOSchema.safeParse({
        ...valid,
        ctaUrl: "http://cuidda.digital",
        html,
      }).success,
    ).toBe(true);
  });

  it.each<[string, Record<string, unknown>]>([
    ["no name", { ...valid, name: " " }],
    ["a long name", { ...valid, name: "x".repeat(121) }],
    ["a long subject", { ...valid, subject: "x".repeat(201) }],
    ["a subject in two lines", { ...valid, subject: "a\nb" }],
    ["a long preheader", { ...valid, preheader: "x".repeat(201) }],
    ["a javascript link", { ...valid, ctaUrl: "javascript:alert(1)" }],
    ["an ftp link", { ...valid, ctaUrl: "ftp://x.com/a" }],
    ["a long link", { ...valid, ctaUrl: `https://x.com/${"a".repeat(2000)}` }],
    ["no HTML", { ...valid, html: "" }],
    ["HTML past 512 KB", { ...valid, html: "é".repeat(256 * 1024 + 1) }],
    ["another field", { ...valid, accountId: "x" }],
  ])("refuses %s", (_label, body) => {
    expect(CreateEmailTemplateDTOSchema.safeParse(body).success).toBe(false);
  });

  it("accepts exactly the body the shared contract declares", () => {
    expectTypeOf<
      z.input<typeof CreateEmailTemplateDTOSchema>
    >().toEqualTypeOf<CreateEmailTemplateRequestDTO>();
  });
});

describe("UpdateEmailTemplateDTOSchema", () => {
  it("takes any field, and clears the preheader with null", () => {
    expect(UpdateEmailTemplateDTOSchema.parse({ name: "Novo" })).toEqual({
      name: "Novo",
    });
    expect(UpdateEmailTemplateDTOSchema.parse({ preheader: null })).toEqual({
      preheader: null,
    });
  });

  it("refuses an empty change", () => {
    expect(UpdateEmailTemplateDTOSchema.safeParse({}).success).toBe(false);
  });

  it("accepts exactly the body the shared contract declares", () => {
    expectTypeOf<
      z.input<typeof UpdateEmailTemplateDTOSchema>
    >().toEqualTypeOf<UpdateEmailTemplateRequestDTO>();
  });
});
