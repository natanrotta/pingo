import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { InMemoryRecordCustomFieldsRepository } from "@modules/custom-fields/test/in-memory-record-custom-fields.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { UnlinkCustomFieldTemplateUseCase } from "./unlink-custom-field-template.use-case";

describe("UnlinkCustomFieldTemplateUseCase", () => {
  const templates = new InMemoryCustomFieldTemplatesRepository();
  const records = new InMemoryRecordCustomFieldsRepository(templates);
  const sut = new UnlinkCustomFieldTemplateUseCase(records);
  const template = templates.seed({ fields: [{ id: "cpf" }] });
  const deal = { kind: "deal" as const, accountId: "a", id: "d1" };

  it("takes a template off a deal and keeps its answers", async () => {
    records.addRecord(deal, [template.id], { cpf: "1" });
    const { templates: shown } = await sut.execute(
      deal,
      template.id,
      SYSTEM_ORIGIN,
    );
    expect(shown).toEqual([]);
    // The answer waits for the template to be linked again.
    expect((await records.find(deal))?.values.get("cpf")).toBe("1");
  });

  it("leaves an archived template to come back where it was", async () => {
    records.addRecord(deal, [template.id], { cpf: "1" });
    await templates.setArchived("a", template.id, true);
    await expect(
      sut.execute(deal, template.id, SYSTEM_ORIGIN),
    ).rejects.toMatchObject({
      code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_ARCHIVED,
    });
    await templates.setArchived("a", template.id, false);
    expect((await records.find(deal))?.templates).toHaveLength(1);
  });

  it("does not find a deal of another account", async () => {
    await expect(
      sut.execute({ ...deal, accountId: "b" }, template.id, SYSTEM_ORIGIN),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
  });
});
