import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { InMemoryRecordCustomFieldsRepository } from "@modules/custom-fields/test/in-memory-record-custom-fields.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { HideCustomFieldUseCase } from "./hide-custom-field.use-case";

describe("HideCustomFieldUseCase", () => {
  const templates = new InMemoryCustomFieldTemplatesRepository();
  const records = new InMemoryRecordCustomFieldsRepository(templates);
  const sut = new HideCustomFieldUseCase(records);
  const template = templates.seed({ fields: [{ id: "cpf" }, { id: "rg" }] });
  const ana = { kind: "contact" as const, accountId: "a", id: "c1" };
  const bia = { ...ana, id: "c2" };

  it("takes a field out of one contact only, and keeps its answer", async () => {
    records.addRecord(ana, [template.id], { cpf: "1" });
    records.addRecord(bia, [template.id], { cpf: "2" });
    const { templates: shown } = await sut.execute(
      ana,
      template.id,
      "cpf",
      SYSTEM_ORIGIN,
    );
    expect(shown[0]?.fields.map(({ id }) => id)).toEqual(["rg"]);
    const others = (await records.find(bia))!.templates[0]!.fields;
    expect(others.map(({ id }) => id)).toEqual(["cpf", "rg"]);
    expect((await records.find(ana))?.values.get("cpf")).toBe("1");
  });

  it("does not find a field the template does not have, nor another account's contact", async () => {
    await expect(
      sut.execute(ana, template.id, "x", SYSTEM_ORIGIN),
    ).rejects.toMatchObject({
      code: ErrorCodes.CUSTOM_FIELD_NOT_FOUND,
    });
    await expect(
      sut.execute(
        { ...ana, accountId: "b" },
        template.id,
        "cpf",
        SYSTEM_ORIGIN,
      ),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_NOT_FOUND });
  });
});
