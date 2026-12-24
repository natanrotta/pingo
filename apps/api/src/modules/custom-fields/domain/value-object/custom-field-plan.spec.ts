import { makeField } from "@modules/custom-fields/test/custom-field.factory";
import { ErrorCodes } from "@shared/error/error-codes";
import { type FieldDraft, planFields } from "./custom-field-plan";

const draft = (overrides: Partial<FieldDraft> = {}): FieldDraft => ({
  label: "Campo",
  type: "TEXT",
  options: [],
  isRequired: false,
  defaultValue: null,
  ...overrides,
});

describe("planFields", () => {
  const plan = makeField({
    id: "plan",
    type: "OPTION",
    options: [
      { id: "gold", label: "Gold", isArchived: false },
      { id: "silver", label: "Silver", isArchived: false },
      { id: "bronze", label: "Bronze", isArchived: true },
    ],
  });

  it("archives an option left out, renames by id and brings one back", () => {
    const { fields, retyped } = planFields(
      [plan],
      [
        draft({
          id: "plan",
          type: "OPTION",
          options: [
            { id: "gold", label: "Ouro" },
            { id: "bronze", label: "Bronze" },
          ],
          defaultValue: "gold",
        }),
      ],
    );
    expect(fields[0]).toMatchObject({
      id: "plan",
      defaultValue: "gold",
      options: [
        { id: "gold", label: "Ouro", isArchived: false },
        { id: "bronze", label: "Bronze", isArchived: false },
        { id: "silver", label: "Silver", isArchived: true },
      ],
    });
    expect(retyped).toEqual([]);
  });

  it("names the fields that change type, and drops options of other types", () => {
    const { fields, retyped } = planFields(
      [plan],
      [
        draft({
          id: "plan",
          type: "NUMBER",
          options: [{ id: "gold", label: "Gold" }],
        }),
      ],
    );
    expect(retyped).toEqual(["plan"]);
    expect(fields[0]?.options).toEqual([]);
  });

  it("refuses a default value that does not fit, or an archived one", () => {
    const refused = (value: FieldDraft) =>
      expect(() => planFields([plan], [value])).toThrow(
        expect.objectContaining({
          code: ErrorCodes.CUSTOM_FIELD_VALUE_INVALID,
          details: { fields: ["Campo"] },
        }),
      );
    refused(draft({ type: "NUMBER", defaultValue: "x" }));
    refused(
      draft({
        id: "plan",
        type: "OPTION",
        options: [{ id: "gold", label: "Gold" }],
        defaultValue: "silver",
      }),
    );
  });

  it("refuses an id the template does not have now", () => {
    const deleted = makeField({ id: "gone", isDeleted: true });
    for (const id of ["gone", "other"])
      expect(() => planFields([deleted], [draft({ id })])).toThrow(
        expect.objectContaining({ code: ErrorCodes.CUSTOM_FIELD_NOT_FOUND }),
      );
  });
});
