import { ContactImport } from "./contact-import.entity";

describe("ContactImport", () => {
  const make = () =>
    new ContactImport({
      id: "i1",
      accountId: "a",
      status: "PROCESSING",
      fileName: "contatos.csv",
      mapping: { Nome: "name", Email: "email" },
      totalRows: 10,
      processedRows: 4,
      counters: { created: 2, updated: 1, skipped: 1, failed: 0 },
      errorCode: null,
      startedAt: new Date("2026-12-06T10:00:00.000Z"),
      completedAt: null,
      createdAt: new Date("2026-12-06T09:59:00.000Z"),
    });

  it("is processing, not pending", () => {
    const entity = make();
    expect(entity.isProcessing).toBe(true);
    expect(entity.isPending).toBe(false);
  });

  it("tells its progress without the file's details", () => {
    expect(make().toProgress()).toEqual({
      id: "i1",
      status: "PROCESSING",
      totalRows: 10,
      processedRows: 4,
      counters: { created: 2, updated: 1, skipped: 1, failed: 0 },
    });
  });

  it("serializes the dates as ISO and never the account", () => {
    const json = make().toJSON();
    expect(json).toMatchObject({
      fileName: "contatos.csv",
      mapping: { Nome: "name", Email: "email" },
      startedAt: "2026-12-06T10:00:00.000Z",
      completedAt: null,
      createdAt: "2026-12-06T09:59:00.000Z",
      errorCode: null,
    });
    expect(json).not.toHaveProperty("accountId");
  });
});
