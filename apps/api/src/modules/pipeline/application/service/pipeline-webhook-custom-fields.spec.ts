import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import type { PipelineWebhookFieldMapDTO } from "@pingo/shared-types";
import { webhookWorld } from "@modules/pipeline/test/pipeline-world";
import { customTemplateArchived } from "@modules/custom-fields/domain/value-object/custom-field-errors";

const RECORD = { kind: "contact", accountId: "a", id: "c1" } as const;

describe("PipelineWebhookCustomFields", () => {
  const setup = async () => {
    const world = await webhookWorld();
    const template = world.customTemplates.seed({
      name: "Dados pessoais",
      fields: [
        { id: "city", label: "Cidade", isRequired: true },
        { id: "age", label: "Idade", type: "NUMBER" },
      ],
    });
    const line = (fieldId: string, templateId = template.id) =>
      ({ key: fieldId, kind: "contact", templateId, fieldId }) as const;
    const lines: PipelineWebhookFieldMapDTO[] = [
      { key: "email", field: "email" },
      line("city"),
      line("age"),
    ];
    const stored = async () => {
      const found = await world.records.find(RECORD);
      return {
        templates: found?.templates.map(({ id }) => id),
        values: Object.fromEntries(found?.values ?? []),
      };
    };
    const fill = (payload: Record<string, unknown>, isNew = false) =>
      world.customFields.fill(RECORD, isNew, lines, payload, SYSTEM_ORIGIN);
    return { ...world, template, line, lines, stored, fill };
  };

  it("links the template by itself and answers its fields", async () => {
    const { records, template, fill, stored } = await setup();
    records.addRecord(RECORD);
    expect(await fill({ city: "Floripa", age: "31" }, true)).toEqual([]);
    expect(await stored()).toEqual({
      templates: [template.id],
      values: { city: "Floripa", age: 31 },
    });
  });

  it("links nothing when no value came, and a required field may stay blank", async () => {
    const { records, template, fill, stored } = await setup();
    records.addRecord(RECORD);
    expect(await fill({ city: " " }, true)).toEqual([]);
    expect((await stored()).templates).toEqual([]);
    expect(await fill({ age: 31 }, true)).toEqual([]);
    expect(await stored()).toEqual({
      templates: [template.id],
      values: { age: 31 },
    });
  });

  it("skips the value that does not fit, keeps the others, and says which", async () => {
    const { records, fill, stored } = await setup();
    records.addRecord(RECORD);
    expect(await fill({ city: "Floripa", age: "trinta" }, true)).toEqual([
      "age",
    ]);
    expect((await stored()).values).toEqual({ city: "Floripa" });
  });

  it("only gives a record that exists what it lacks", async () => {
    const { records, template, fill, stored } = await setup();
    records.addRecord(RECORD, [template.id], { city: "São José" });
    expect(await fill({ city: "Floripa", age: 31 })).toEqual(["city"]);
    expect((await stored()).values).toEqual({ city: "São José", age: 31 });
  });

  it("does not change an answer kept from a template taken out of the record", async () => {
    const { records, customFields, template, lines, fill, stored } =
      await setup();
    records.addRecord(RECORD, [template.id], { city: "São José" });
    await records.unlink(RECORD, template.id, SYSTEM_ORIGIN);
    const payload = { city: "Floripa" };
    expect(
      (await customFields.preview("a", "contact", RECORD, lines, payload)).map(
        ({ outcome }) => outcome,
      ),
    ).toEqual(["KEPT", "MISSING"]);
    expect(await fill(payload)).toEqual(["city"]);
    expect(await stored()).toEqual({
      templates: [],
      values: { city: "São José" },
    });
  });

  it("takes the place of a default value in a new record", async () => {
    const { records, template, fill, stored } = await setup();
    records.addRecord(RECORD, [template.id], { city: "São José" });
    expect(await fill({ city: "Floripa" }, true)).toEqual([]);
    expect((await stored()).values).toEqual({ city: "Floripa" });
  });

  it("skips a template archived or deleted, and a field that left", async () => {
    const world = await setup();
    const { records, customTemplates, customFields, line } = world;
    records.addRecord(RECORD);
    const archived = customTemplates.seed({
      isArchived: true,
      fields: [{ id: "x" }],
    });
    const lines = [
      line("x", archived.id),
      line("y", "deleted"),
      line("gone"),
      line("city"),
    ];
    const payload = { x: "1", y: "2", gone: "3", city: "Floripa" };
    expect(
      await customFields.fill(RECORD, true, lines, payload, SYSTEM_ORIGIN),
    ).toEqual(["x", "y", "gone"]);
    expect((await world.stored()).values).toEqual({ city: "Floripa" });
  });

  it("does not answer a field out of the version the record has", async () => {
    const world = await setup();
    const { records, customTemplates, template } = world;
    records.addRecord(RECORD, [template.id]);
    customTemplates.seed({
      id: template.id,
      version: 2,
      fields: [...template.fields, { id: "new", label: "Novo" }],
    });
    const lines = [world.line("new"), world.line("city")];
    expect(
      await world.customFields.fill(
        RECORD,
        false,
        lines,
        {
          new: "1",
          city: "Floripa",
        },
        SYSTEM_ORIGIN,
      ),
    ).toEqual(["new"]);
    expect((await world.stored()).values).toEqual({ city: "Floripa" });
  });

  it("leaves out the template past the most a record has", async () => {
    const { records, customTemplates, template, fill, stored } = await setup();
    const others = Array.from(
      { length: 5 },
      () => customTemplates.seed({ fields: [] }).id,
    );
    records.addRecord(RECORD, others);
    expect(await fill({ city: "Floripa", age: 31 })).toEqual(["city", "age"]);
    expect((await stored()).templates).not.toContain(template.id);
  });

  it("goes on when the template changes meanwhile, and not when the database fails", async () => {
    const { records, fill } = await setup();
    records.addRecord(RECORD);
    const link = vi.spyOn(records, "link");
    link.mockRejectedValueOnce(customTemplateArchived());
    expect(await fill({ city: "Floripa" }, true)).toEqual(["city"]);
    link.mockResolvedValueOnce(false);
    expect(await fill({ city: "Floripa" }, true)).toEqual(["city"]);
    link.mockRejectedValueOnce(new Error("down"));
    await expect(fill({ city: "Floripa" }, true)).rejects.toThrow("down");
  });

  it("previews without writing: what a new record gets, with the templates that apply by themselves", async () => {
    const world = await setup();
    const { customFields, customTemplates, lines, records } = world;
    for (let i = 0; i < 4; i++)
      customTemplates.seed({ appliesToContacts: true, fields: [] });
    const payload = { city: "Floripa", age: "x" };
    const preview = () =>
      customFields.preview("a", "contact", null, lines, payload);
    expect(await preview()).toEqual([
      expect.objectContaining({
        fieldId: "city",
        outcome: "FILLED",
        value: "Floripa",
      }),
      expect.objectContaining({
        fieldId: "age",
        outcome: "INVALID",
        value: null,
      }),
    ]);
    customTemplates.seed({ appliesToContacts: true, fields: [] });
    expect((await preview()).map(({ outcome }) => outcome)).toEqual([
      "UNAVAILABLE",
      "INVALID",
    ]);
    expect(await records.find(RECORD)).toBeNull();
  });

  it("previews a record that exists, and nothing of the other kind", async () => {
    const { customFields, lines, records, template } = await setup();
    records.addRecord(RECORD, [template.id], { city: "São José" });
    expect(
      (
        await customFields.preview("a", "contact", RECORD, lines, {
          city: "Floripa",
        })
      ).map(({ outcome }) => outcome),
    ).toEqual(["KEPT", "MISSING"]);
    expect(
      await customFields.preview("a", "deal", null, lines, { city: "x" }),
    ).toEqual([]);
  });
});
