import {
  ListContactImportsDTOSchema,
  StartContactImportDTOSchema,
} from "./contact-import.dto";

describe("StartContactImportDTOSchema", () => {
  it("takes columns mapped to known fields", () => {
    expect(
      StartContactImportDTOSchema.parse({
        mapping: { Nome: "name", "E-mail": "email" },
      }),
    ).toEqual({ mapping: { Nome: "name", "E-mail": "email" } });
  });

  it("refuses an unknown field and extra keys", () => {
    expect(
      StartContactImportDTOSchema.safeParse({ mapping: { Cidade: "city" } })
        .success,
    ).toBe(false);
    expect(
      StartContactImportDTOSchema.safeParse({ mapping: {}, other: 1 }).success,
    ).toBe(false);
  });
});

describe("ListContactImportsDTOSchema", () => {
  it("defaults the limit and reads it from the query string", () => {
    expect(ListContactImportsDTOSchema.parse({})).toEqual({ limit: 20 });
    expect(ListContactImportsDTOSchema.parse({ limit: "5" })).toEqual({
      limit: 5,
    });
  });

  it("caps the limit", () => {
    expect(ListContactImportsDTOSchema.safeParse({ limit: "51" }).success).toBe(
      false,
    );
  });
});
