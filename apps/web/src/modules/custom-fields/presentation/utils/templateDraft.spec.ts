import { describe, expect, it } from "vitest";
import {
  addOption,
  changeType,
  emptyTemplate,
  type FieldDraft,
  fieldErrorsOf,
  hasErrors,
  isSameTemplate,
  moveField,
  newField,
  newId,
  removeOption,
  templateChangesOf,
  templateErrorsOf,
  toTemplateInput,
} from "./templateDraft";

const field = (overrides: Partial<FieldDraft> = {}): FieldDraft => ({
  ...newField(),
  label: "Plano",
  type: "OPTION",
  options: [{ id: "a", label: "Ouro" }],
  ...overrides,
});

describe("templateDraft", () => {
  it("makes ids the API takes", () => {
    expect(newId()).toMatch(
      /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/,
    );
  });

  it("brings back an archived option of the same label, and none twice", () => {
    const archived = [{ id: "old", label: "Prata", isArchived: true }];
    const next = addOption(field({ archived }), " prata ");
    expect(next.options[1]).toEqual({ id: "old", label: "prata" });
    expect(addOption(next, "OURO")).toBe(next);
  });

  it("adds an option removed by mistake back as the same one", () => {
    const back = addOption(removeOption(field(), "a"), "Ouro");
    expect(back.options).toEqual([{ id: "a", label: "Ouro" }]);
    // Renamed since, it is not brought back twice.
    const renamed = { ...back, options: [{ id: "a", label: "Prata" }] };
    expect(addOption(renamed, "Ouro").options[1]?.id).not.toBe("a");
  });

  it("takes a removed option off the default value", () => {
    expect(removeOption(field({ defaultValue: "a" }), "a")).toMatchObject({
      options: [],
      defaultValue: null,
    });
    const multi = field({ type: "MULTI_OPTION", defaultValue: ["a", "b"] });
    expect(removeOption(multi, "a").defaultValue).toEqual(["b"]);
  });

  it("starts over with another type, options kept between the two that have them", () => {
    const filled = field({ defaultValue: "a" });
    expect(changeType(filled, "MULTI_OPTION")).toMatchObject({
      options: filled.options,
      defaultValue: null,
    });
    expect(changeType(filled, "TEXT").options).toEqual([]);
  });

  it("moves a field inside the list only", () => {
    const fields = [field({ key: "1" }), field({ key: "2" })];
    expect(moveField(fields, 1, 0).map(({ key }) => key)).toEqual(["2", "1"]);
    expect(moveField(fields, 0, -1)).toBe(fields);
  });

  it("says what is missing in a field and in the template", () => {
    expect(fieldErrorsOf(field({ label: " ", options: [] }))).toEqual({
      label: "field.errors.label",
      options: "field.errors.noOptions",
    });
    const options = [
      { id: "a", label: "Ouro" },
      { id: "b", label: "ouro " },
    ];
    expect(fieldErrorsOf(field({ options }))).toEqual({
      options: "field.errors.sameOption",
    });
    expect(hasErrors(fieldErrorsOf(field()))).toBe(false);

    expect(templateErrorsOf(emptyTemplate())).toEqual({
      name: "editor.errors.name",
      fields: "editor.errors.fields",
    });
    const good = { ...emptyTemplate(), name: "Dados", fields: [field()] };
    expect(hasErrors(templateErrorsOf(good))).toBe(false);
  });

  it("takes two drafts that save the same as the same", () => {
    const draft = { ...emptyTemplate(), name: "Dados", fields: [field()] };
    expect(isSameTemplate(draft, { ...draft, name: "Dados " })).toBe(true);
    expect(isSameTemplate(draft, { ...draft, fields: [] })).toBe(false);
  });

  it("says what a save changes in the records, and only that", () => {
    const saved = (id: string, overrides: Partial<FieldDraft> = {}) =>
      field({ key: id, id, label: id, ...overrides });
    const base = {
      ...emptyTemplate(),
      name: "Dados",
      fields: ["a", "b", "c", "d"].map((id) => saved(id, { answerCount: 2 })),
    };
    expect(templateChangesOf(base, base)).toEqual([]);
    expect(
      templateChangesOf(base, {
        ...base,
        name: "Dados ",
        appliesToDeals: true,
        fields: base.fields.map((each) => ({ ...each, defaultValue: "a" })),
      }),
    ).toEqual([]);
    expect(
      templateChangesOf(base, {
        ...base,
        description: "Nova",
        fields: [
          saved("b", { type: "TEXT", options: [] }),
          saved("a", { label: "A1", isRequired: true, options: [] }),
          field({ label: "Porte" }),
          saved("d"),
        ],
      }),
    ).toEqual([
      { kind: "info", name: "Dados" },
      { kind: "retyped", name: "b" },
      { kind: "renamed", name: "A1", from: "a" },
      { kind: "options", name: "A1" },
      { kind: "required", name: "A1" },
      { kind: "added", name: "Porte" },
      { kind: "removed", name: "c", answerCount: 2 },
      { kind: "order", name: "" },
    ]);
  });

  it("sends the id of a saved field and none of a new one", () => {
    const { fields } = toTemplateInput({
      ...emptyTemplate(),
      name: "Dados",
      fields: [field({ id: "f1" }), field()],
    });
    expect(fields[0]?.id).toBe("f1");
    expect(fields[1]).not.toHaveProperty("id");
  });
});
