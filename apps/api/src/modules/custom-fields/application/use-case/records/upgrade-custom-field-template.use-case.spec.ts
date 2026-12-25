import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { InMemoryRecordCustomFieldsRepository } from "@modules/custom-fields/test/in-memory-record-custom-fields.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { UpgradeCustomFieldTemplateUseCase } from "./upgrade-custom-field-template.use-case";

describe("UpgradeCustomFieldTemplateUseCase", () => {
  const templates = new InMemoryCustomFieldTemplatesRepository();
  const records = new InMemoryRecordCustomFieldsRepository(templates);
  const sut = new UpgradeCustomFieldTemplateUseCase(records);
  const deal = { kind: "deal" as const, accountId: "a", id: "d1" };

  it("shows the last version: what is new is blank, what left stays where it was answered", async () => {
    const { id } = templates.seed({
      name: "Antes",
      fields: [{ id: "cpf" }, { id: "rg" }],
    });
    records.addRecord(deal, [id], { rg: "123" });
    templates.seed({
      id,
      name: "Depois",
      version: 2,
      fields: [
        { id: "cnh", defaultValue: "x" },
        { id: "cpf", isDeleted: true },
        { id: "rg", isDeleted: true },
      ],
    });
    const { templates: shown } = await sut.execute(deal, id, SYSTEM_ORIGIN);
    expect(shown).toMatchObject([
      {
        name: "Depois",
        isOutdated: false,
        fields: [
          { id: "cnh", value: null, isArchived: false },
          { id: "rg", value: "123", isArchived: true },
        ],
      },
    ]);
  });

  it("does not find a deal of another account, nor a template not linked", async () => {
    await expect(
      sut.execute({ ...deal, accountId: "b" }, "t", SYSTEM_ORIGIN),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
    await expect(sut.execute(deal, "t", SYSTEM_ORIGIN)).rejects.toMatchObject({
      code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_NOT_FOUND,
    });
  });
});
