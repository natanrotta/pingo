import {
  SYSTEM_ORIGIN,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { InMemoryRecordCustomFieldsRepository } from "@modules/custom-fields/test/in-memory-record-custom-fields.repository";
import { recordNotFound } from "@modules/custom-fields/domain/value-object/custom-field-errors";
import { ErrorCodes } from "@shared/error/error-codes";
import { BulkTemplateUseCase } from "./bulk-template.use-case";

describe("BulkTemplateUseCase", () => {
  const setup = () => {
    const templates = new InMemoryCustomFieldTemplatesRepository();
    const records = new InMemoryRecordCustomFieldsRepository(templates);
    const template = templates.seed({ fields: [{ id: "cpf" }] });
    for (const id of ["d1", "d2"])
      records.addRecord({ kind: "deal", accountId: "a", id }, []);
    const run = (
      input: Partial<Parameters<BulkTemplateUseCase["execute"]>[0]> = {},
    ) =>
      new BulkTemplateUseCase(records).execute({
        accountId: "a",
        kind: "deal",
        ids: ["d1", "d2"],
        templateId: template.id,
        action: "link",
        origin: SYSTEM_ORIGIN,
        ...input,
      });
    return { records, template, run };
  };

  it("does each record, and says which ones the account does not have", async () => {
    const { run } = setup();
    expect(await run({ ids: ["d1", "gone", "d2"] })).toMatchObject({
      succeeded: 2,
      failed: [{ id: "gone", code: ErrorCodes.DEAL_NOT_FOUND }],
    });
    expect(await run({ accountId: "b" })).toMatchObject({ succeeded: 0 });
  });

  it("is one mass operation, with a line per record it changed", async () => {
    const { records, template, run } = setup();
    await run({ ids: ["d1"] });
    await run({ origin: userOrigin("u-1") });
    await run({ action: "unlink" });
    const about = { id: template.id, name: template.name };
    expect(
      records.events.map(({ dealId, payload }) => [dealId, payload]),
    ).toEqual([
      ["d1", { template: { ...about, change: "linked" } }],
      ["d2", { template: { ...about, change: "linked" } }],
      ["d1", { template: { ...about, change: "unlinked" } }],
      ["d2", { template: { ...about, change: "unlinked" } }],
    ]);
    const batches = records.events.map(({ origin }) => origin.batchId);
    expect(new Set(batches).size).toBe(3);
    expect(batches[2]).toBe(batches[3]);
    expect(records.events[1]?.origin).toMatchObject(userOrigin("u-1"));
  });

  it("asks for each record first, and leaves out the one refused", async () => {
    const { records, run } = setup();
    const beforeEach = async (id: string) => {
      if (id === "d1") throw recordNotFound("deal");
    };
    expect(await run({ beforeEach })).toMatchObject({ succeeded: 1 });
    expect(records.events.map(({ dealId }) => dealId)).toEqual(["d2"]);
  });
});
