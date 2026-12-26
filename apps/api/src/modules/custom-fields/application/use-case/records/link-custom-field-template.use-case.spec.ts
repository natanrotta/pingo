import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { InMemoryRecordCustomFieldsRepository } from "@modules/custom-fields/test/in-memory-record-custom-fields.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { LinkCustomFieldTemplateUseCase } from "./link-custom-field-template.use-case";

describe("LinkCustomFieldTemplateUseCase", () => {
  const templates = new InMemoryCustomFieldTemplatesRepository();
  const records = new InMemoryRecordCustomFieldsRepository(templates);
  const sut = new LinkCustomFieldTemplateUseCase(records);
  const template = templates.seed({ fields: [{ id: "cpf" }] });
  const deal = { kind: "deal" as const, accountId: "a", id: "d1" };

  it("links a template to a deal", async () => {
    records.addRecord(deal, []);
    const { templates: shown } = await sut.execute(
      deal,
      template.id,
      SYSTEM_ORIGIN,
    );
    expect(shown.map(({ id }) => id)).toEqual([template.id]);
  });

  it("does not find a deal of another account", async () => {
    await expect(
      sut.execute({ ...deal, accountId: "b" }, template.id, SYSTEM_ORIGIN),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
  });
});
