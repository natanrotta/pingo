import { PickerPageQuerySchema, UuidParamSchema } from "./common.dto";

describe("UuidParamSchema", () => {
  it("accepts a UUID id", () => {
    const id = "2f1c4b8e-7d9a-4c3e-9f0b-1a2b3c4d5e6f";
    expect(UuidParamSchema.parse({ id }).id).toBe(id);
  });

  it("rejects a non-UUID id with the plain `uuid` validation (no custom message — the i18n error map owns the text)", () => {
    const result = UuidParamSchema.safeParse({ id: "nope" });
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues[0]!;
      expect(issue.code).toBe("invalid_string");
      expect(issue).toMatchObject({ validation: "uuid" });
      expect(issue.message).toBe("Invalid uuid");
    }
  });

  it("rejects a missing id", () => {
    expect(UuidParamSchema.safeParse({}).success).toBe(false);
  });
});

describe("PickerPageQuerySchema", () => {
  it("pages 20 at a time, from the query string, blank search as none", () => {
    expect(PickerPageQuerySchema.parse({})).toEqual({ limit: 20 });
    expect(
      PickerPageQuerySchema.parse({
        search: "  pre ",
        cursor: "abc",
        limit: "5",
      }),
    ).toEqual({ search: "pre", cursor: "abc", limit: 5 });
    expect(
      PickerPageQuerySchema.parse({ search: "   " }).search,
    ).toBeUndefined();
  });

  it("refuses a limit outside 1–100, or a field it does not know", () => {
    for (const limit of ["0", "101", "1.5", "x"]) {
      expect(PickerPageQuerySchema.safeParse({ limit }).success).toBe(false);
    }
    expect(PickerPageQuerySchema.safeParse({ limit: "100" }).success).toBe(
      true,
    );
    expect(PickerPageQuerySchema.safeParse({ page: "1" }).success).toBe(false);
  });
});
