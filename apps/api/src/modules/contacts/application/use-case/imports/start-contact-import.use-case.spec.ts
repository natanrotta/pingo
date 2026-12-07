import { mockLoggerProvider } from "@test/mocks/providers.mock";
import { FakeContactImportQueue } from "@modules/contacts/test/fake-contact-import-queue";
import { InMemoryContactImportsRepository } from "@modules/contacts/test/in-memory-contact-imports.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { StartContactImportUseCase } from "./start-contact-import.use-case";

const FILE = new TextEncoder().encode("Nome,Email,Fone\nAna,ana@x.com,\n");

describe("StartContactImportUseCase", () => {
  let imports: InMemoryContactImportsRepository;
  let queue: FakeContactImportQueue;
  let sut: StartContactImportUseCase;

  beforeEach(() => {
    imports = new InMemoryContactImportsRepository();
    queue = new FakeContactImportQueue();
    sut = new StartContactImportUseCase(imports, queue, mockLoggerProvider());
  });

  const pending = () => imports.seed({ file: FILE, totalRows: 1 });

  it("starts it with the mapping and asks for its first turn", async () => {
    const { id } = pending();
    const result = await sut.execute({
      accountId: "a",
      id,
      mapping: { Nome: "name", Email: "email" },
    });
    expect(result).toMatchObject({
      status: "PROCESSING",
      mapping: { Nome: "name", Email: "email" },
    });
    expect(queue.runs).toEqual([{ accountId: "a", importId: id }]);
    expect(imports.told.map((item) => item.status)).toEqual(["PROCESSING"]);
  });

  it.each([
    ["a column the file lacks", { Cidade: "name", Email: "email" }],
    ["a field mapped twice", { Email: "email", Fone: "email" }],
    ["no e-mail nor phone", { Nome: "name" }],
  ] as const)("refuses %s", async (_case, mapping) => {
    const { id } = pending();
    await expect(
      sut.execute({ accountId: "a", id, mapping }),
    ).rejects.toMatchObject({
      code: ErrorCodes.CONTACT_IMPORT_INVALID_MAPPING,
    });
    expect(queue.runs).toEqual([]);
  });

  it("is a 404 for another account's import", async () => {
    const { id } = imports.seed({ accountId: "b", file: FILE });
    await expect(
      sut.execute({ accountId: "a", id, mapping: { Email: "email" } }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_IMPORT_NOT_FOUND });
  });

  it("refuses one that already started", async () => {
    const { id } = imports.seed({ status: "COMPLETED" });
    await expect(
      sut.execute({ accountId: "a", id, mapping: { Email: "email" } }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_IMPORT_NOT_PENDING });
  });

  it("refuses while another import runs", async () => {
    imports.seed({ status: "PROCESSING" });
    const { id } = pending();
    await expect(
      sut.execute({ accountId: "a", id, mapping: { Email: "email" } }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_IMPORT_RUNNING });
  });

  it("fails the import when its job cannot be asked for", async () => {
    const { id } = pending();
    queue.failNext = true;
    await expect(
      sut.execute({ accountId: "a", id, mapping: { Email: "email" } }),
    ).rejects.toThrow("queue down");
    expect(await imports.findById("a", id)).toMatchObject({ status: "FAILED" });
  });
});
