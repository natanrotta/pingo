import { CreateLostReasonDTOSchema } from "./lost-reason.dto";

describe("lost reason DTOs", () => {
  it("trims the label and keeps it between 1 and 120 characters", () => {
    expect(CreateLostReasonDTOSchema.parse({ label: "  Preço " })).toEqual({
      label: "Preço",
    });
    expect(CreateLostReasonDTOSchema.safeParse({ label: "   " }).success).toBe(
      false,
    );
    expect(
      CreateLostReasonDTOSchema.safeParse({ label: "x".repeat(121) }).success,
    ).toBe(false);
    expect(
      CreateLostReasonDTOSchema.safeParse({ label: "x".repeat(120) }).success,
    ).toBe(true);
    expect(
      CreateLostReasonDTOSchema.safeParse({ label: "a", accountId: "b" })
        .success,
    ).toBe(false);
  });
});
