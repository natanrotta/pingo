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
  html: "<p>Oi</p>",
};

describe("CreateEmailTemplateDTOSchema", () => {
  it("trims the name and the subject", () => {
    expect(
      CreateEmailTemplateDTOSchema.parse({
        ...valid,
        name: " Convite ",
        subject: " Oi {{nome}} ",
      }),
    ).toEqual(valid);
  });

  it("takes HTML of exactly 512 KB", () => {
    const html = "é".repeat(256 * 1024);
    expect(
      CreateEmailTemplateDTOSchema.safeParse({
        ...valid,
        html,
      }).success,
    ).toBe(true);
  });

  it.each<[string, Record<string, unknown>]>([
    ["no name", { ...valid, name: " " }],
    ["a long name", { ...valid, name: "x".repeat(121) }],
    ["a long subject", { ...valid, subject: "x".repeat(201) }],
    ["a subject in two lines", { ...valid, subject: "a\nb" }],
    ["a subject with a control character", { ...valid, subject: "a\u0007b" }],
    ["a subject with a bidi mark", { ...valid, subject: "a\u202eb" }],
    [
      "a button link (no longer a field)",
      { ...valid, ctaUrl: "https://x.com" },
    ],
    ["a preheader (no longer a field)", { ...valid, preheader: "Veja" }],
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
  it("takes any field", () => {
    expect(UpdateEmailTemplateDTOSchema.parse({ name: "Novo" })).toEqual({
      name: "Novo",
    });
    expect(UpdateEmailTemplateDTOSchema.parse({ html: "<p>a</p>" })).toEqual({
      html: "<p>a</p>",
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
