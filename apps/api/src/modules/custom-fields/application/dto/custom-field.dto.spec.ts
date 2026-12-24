import { randomUUID } from "node:crypto";
import type {
  CreateCustomFieldTemplateRequestDTO,
  NewRecordCustomFieldsDTO as NewRecordContract,
  SaveCustomFieldValuesRequestDTO,
  UpdateCustomFieldTemplateRequestDTO,
} from "@pingo/shared-types";
import type { z } from "zod";
import {
  CreateCustomFieldTemplateDTOSchema,
  NewRecordCustomFieldsDTOSchema,
  SaveCustomFieldValuesDTOSchema,
  UpdateCustomFieldTemplateDTOSchema,
} from "./custom-field.dto";

const body = (field: object = {}, rest: object = {}) => ({
  name: " Dados ",
  fields: [{ label: "CPF", type: "TEXT", ...field }],
  ...rest,
});
const option = (label: string) => ({ id: randomUUID(), label });
const accepts = (value: unknown) =>
  CreateCustomFieldTemplateDTOSchema.safeParse(value).success;

describe("custom field DTOs", () => {
  it("fills in what a template leaves out", () => {
    expect(
      CreateCustomFieldTemplateDTOSchema.parse(body({}, { description: " " })),
    ).toEqual({
      name: "Dados",
      description: null,
      appliesToContacts: false,
      appliesToDeals: false,
      fields: [
        {
          label: "CPF",
          type: "TEXT",
          options: [],
          isRequired: false,
          defaultValue: null,
        },
      ],
    });
  });

  it("refuses a template with no field, an unknown type or a stray key", () => {
    expect(accepts({ name: "Dados", fields: [] })).toBe(false);
    expect(accepts(body({ type: "FILE" }))).toBe(false);
    expect(accepts(body({}, { accountId: "x" }))).toBe(false);
  });

  it("asks an option field for options, none repeated", () => {
    const withOptions = (options: unknown[]) =>
      accepts(body({ type: "OPTION", options }));
    expect(withOptions([])).toBe(false);
    expect(withOptions([option("Ouro"), option("ouro")])).toBe(false);
    expect(withOptions([option("Ouro"), option("Prata")])).toBe(true);
  });

  it("refuses the same field twice in a save", () => {
    const id = randomUUID();
    const field = { id, label: "CPF", type: "TEXT" };
    const save = (fields: unknown[]) =>
      UpdateCustomFieldTemplateDTOSchema.safeParse({
        name: "Dados",
        fields,
        updatedAt: "2026-12-24T12:00:00.000Z",
      }).success;
    expect(save([field])).toBe(true);
    expect(save([field, field])).toBe(false);
  });

  it("leaves the linked records alone unless it says so", () => {
    const save = (extra: object) =>
      UpdateCustomFieldTemplateDTOSchema.parse({
        name: "Dados",
        fields: [{ label: "CPF", type: "TEXT" }],
        updatedAt: "2026-12-24T12:00:00.000Z",
        ...extra,
      }).applyToLinked;
    expect(save({})).toBe(false);
    expect(save({ applyToLinked: true })).toBe(true);
  });

  it("takes answers of any shape a field has, by field id", () => {
    const values = {
      [randomUUID()]: "oi",
      [randomUUID()]: 3,
      [randomUUID()]: [randomUUID()],
      [randomUUID()]: null,
    };
    expect(SaveCustomFieldValuesDTOSchema.parse({ values })).toEqual({
      values,
    });
    for (const bad of [{ x: "oi" }, { [randomUUID()]: { a: 1 } }])
      expect(
        SaveCustomFieldValuesDTOSchema.safeParse({ values: bad }).success,
      ).toBe(false);
  });

  it("takes at most five templates on a new record, none repeated", () => {
    const parse = (templateIds: string[]) =>
      NewRecordCustomFieldsDTOSchema.safeParse({ templateIds, values: {} })
        .success;
    const ids = Array.from({ length: 6 }, () => randomUUID());
    expect(parse(ids.slice(0, 5))).toBe(true);
    expect(parse(ids)).toBe(false);
    expect(parse([ids[0]!, ids[0]!])).toBe(false);
  });

  it("stays in step with the shared contract", () => {
    expectTypeOf<
      z.input<typeof CreateCustomFieldTemplateDTOSchema>
    >().toExtend<CreateCustomFieldTemplateRequestDTO>();
    expectTypeOf<CreateCustomFieldTemplateRequestDTO>().toExtend<
      z.input<typeof CreateCustomFieldTemplateDTOSchema>
    >();
    expectTypeOf<UpdateCustomFieldTemplateRequestDTO>().toExtend<
      z.input<typeof UpdateCustomFieldTemplateDTOSchema>
    >();
    expectTypeOf<SaveCustomFieldValuesRequestDTO>().toExtend<
      z.input<typeof SaveCustomFieldValuesDTOSchema>
    >();
    expectTypeOf<NewRecordContract>().toExtend<
      z.input<typeof NewRecordCustomFieldsDTOSchema>
    >();
  });
});
