import { availableCapacity } from "@test/work-capacity";
import { InMemoryContactImportsRepository } from "@modules/contacts/test/in-memory-contact-imports.repository";
import { InMemoryContactsRepository } from "@modules/contacts/test/in-memory-contacts.repository";
import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { ImportContactsUseCase } from "../contacts/import-contacts.use-case";
import {
  IMPORT_BATCH_ROWS,
  IMPORT_TURN_MS,
  RunContactImportUseCase,
} from "./run-contact-import.use-case";

const csv = (text: string) => new TextEncoder().encode(text);
const MAPPING = { Nome: "name", Email: "email", Tags: "tags" } as const;

describe("RunContactImportUseCase", () => {
  let imports: InMemoryContactImportsRepository;
  let contacts: InMemoryContactsRepository;
  let sut: RunContactImportUseCase;

  beforeEach(() => {
    imports = new InMemoryContactImportsRepository();
    const tags = new InMemoryTagsRepository();
    contacts = new InMemoryContactsRepository(tags);
    sut = new RunContactImportUseCase(
      imports,
      new ImportContactsUseCase(availableCapacity, contacts, tags),
    );
  });

  const processing = (text: string, totalRows: number) =>
    imports.seed({
      status: "PROCESSING",
      file: csv(text),
      totalRows,
      mapping: { ...MAPPING },
    });

  it("imports every line, counts each, and completes", async () => {
    const { id } = processing(
      [
        "Nome,Email,Tags",
        "Ana,ana@x.com,vip",
        "Ana de novo,ana@x.com,",
        "Sem contato,,",
        "Ruim,not-an-email,",
      ].join("\n"),
      4,
    );

    await expect(sut.execute({ accountId: "a", id })).resolves.toBe(false);

    const done = await imports.findById("a", id);
    expect(done?.toJSON()).toMatchObject({
      status: "COMPLETED",
      processedRows: 4,
      counters: { created: 1, updated: 1, skipped: 1, failed: 1 },
    });
    expect(
      [...contacts.rows.values()].map((row) => [row.name, row.source]),
    ).toEqual([["Ana", "IMPORT"]]);
    expect(await imports.findFile("a", id)).toBeNull();
  });

  it("goes a batch at a time and tells each one", async () => {
    const lines = Array.from(
      { length: IMPORT_BATCH_ROWS + 1 },
      (_, i) => `P${i},p${i}@x.com,`,
    );
    const { id } = processing(
      `Nome,Email,Tags\n${lines.join("\n")}`,
      lines.length,
    );

    await sut.execute({ accountId: "a", id });

    expect(
      imports.told.map((item) => [item.status, item.processedRows]),
    ).toEqual([
      ["PROCESSING", IMPORT_BATCH_ROWS],
      ["PROCESSING", IMPORT_BATCH_ROWS + 1],
      ["COMPLETED", IMPORT_BATCH_ROWS + 1],
    ]);
    // The whole file is one mass operation in the account's log.
    expect(contacts.events).toHaveLength(IMPORT_BATCH_ROWS + 1);
    for (const { origin } of contacts.events)
      expect(origin).toEqual({ actor: null, source: "import", batchId: id });
  });

  it("stops when the turn's time is up and says lines are left", async () => {
    const lines = Array.from(
      { length: IMPORT_BATCH_ROWS * 2 },
      (_, i) => `P${i},p${i}@x.com,`,
    );
    const { id } = processing(
      `Nome,Email,Tags\n${lines.join("\n")}`,
      lines.length,
    );
    let clock = 0;
    const now = () => {
      clock += IMPORT_TURN_MS / 2 + 1;
      return clock;
    };

    await expect(sut.execute({ accountId: "a", id }, now)).resolves.toBe(true);
    expect((await imports.findById("a", id))?.processedRows).toBe(
      IMPORT_BATCH_ROWS,
    );

    // The next turn goes on from there.
    await expect(sut.execute({ accountId: "a", id })).resolves.toBe(false);
    expect((await imports.findById("a", id))?.toJSON()).toMatchObject({
      status: "COMPLETED",
      processedRows: IMPORT_BATCH_ROWS * 2,
      counters: { created: IMPORT_BATCH_ROWS * 2 },
    });
  });

  it("does nothing for one that is not running (canceled, another account)", async () => {
    const canceled = imports.seed({ status: "CANCELED", file: csv("a\n1") });
    const other = imports.seed({
      status: "PROCESSING",
      accountId: "b",
      file: csv("a\n1"),
    });
    await expect(
      sut.execute({ accountId: "a", id: canceled.id }),
    ).resolves.toBe(false);
    await expect(sut.execute({ accountId: "a", id: other.id })).resolves.toBe(
      false,
    );
    expect(contacts.rows.size).toBe(0);
  });

  it("stops before the next batch when it was canceled meanwhile", async () => {
    const lines = Array.from(
      { length: IMPORT_BATCH_ROWS * 2 },
      (_, i) => `P${i},p${i}@x.com,`,
    );
    const { id } = processing(
      `Nome,Email,Tags\n${lines.join("\n")}`,
      lines.length,
    );
    const record = imports.recordBatch.bind(imports);
    imports.recordBatch = async (...args) => {
      const saved = await record(...args);
      await imports.finish("a", id, { status: "CANCELED" });
      return saved;
    };

    await expect(sut.execute({ accountId: "a", id })).resolves.toBe(false);
    expect((await imports.findById("a", id))?.toJSON()).toMatchObject({
      status: "CANCELED",
      processedRows: IMPORT_BATCH_ROWS,
    });
  });

  it("fails one whose file is gone", async () => {
    const { id } = imports.seed({ status: "PROCESSING", file: null });
    await sut.execute({ accountId: "a", id });
    expect((await imports.findById("a", id))?.toJSON()).toMatchObject({
      status: "FAILED",
      errorCode: ErrorCodes.CONTACT_IMPORT_EMPTY,
    });
  });
});
