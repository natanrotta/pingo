import { CONTACT_IMPORT_MAX_ROWS } from "@pingo/shared-types";
import { InMemoryContactImportsRepository } from "@modules/contacts/test/in-memory-contact-imports.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { CreateContactImportUseCase } from "./create-contact-import.use-case";

const csv = (text: string) => new TextEncoder().encode(text);

describe("CreateContactImportUseCase", () => {
  let imports: InMemoryContactImportsRepository;
  let sut: CreateContactImportUseCase;

  beforeEach(() => {
    imports = new InMemoryContactImportsRepository();
    sut = new CreateContactImportUseCase(imports);
  });

  it("keeps the file waiting and returns what maps its columns", async () => {
    const lines = Array.from({ length: 7 }, (_, i) => `P${i};p${i}@x.com`);
    const result = await sut.execute({
      accountId: "a",
      fileName: "lista.csv",
      file: csv(`Nome;E-mail;Cidade\n${lines.join("\n")}`),
    });

    expect(result.import).toMatchObject({
      status: "PENDING",
      fileName: "lista.csv",
      totalRows: 7,
      processedRows: 0,
    });
    expect(result.headers).toEqual(["Nome", "E-mail", "Cidade"]);
    expect(result.previewRows).toHaveLength(5);
    expect(result.previewRows[0]).toEqual(["P0", "p0@x.com", ""]);
    expect(result.detectedMapping).toEqual({ Nome: "name", "E-mail": "email" });
    expect(await imports.findFile("a", result.import.id)).not.toBeNull();
  });

  it("drops an earlier import uploaded and never started", async () => {
    const old = imports.seed({ status: "PENDING" });
    await sut.execute({ accountId: "a", fileName: "x.csv", file: csv("e\n1") });
    expect(await imports.findById("a", old.id)).toBeNull();
  });

  it("refuses a file with no lines", async () => {
    await expect(
      sut.execute({ accountId: "a", fileName: "x.csv", file: csv("Nome\n") }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_IMPORT_EMPTY });
  });

  it("refuses a file past the limit", async () => {
    const body = "x\n".repeat(CONTACT_IMPORT_MAX_ROWS + 1);
    await expect(
      sut.execute({
        accountId: "a",
        fileName: "x.csv",
        file: csv(`e\n${body}`),
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_IMPORT_TOO_MANY_ROWS });
  });

  it("refuses while another import of the account runs", async () => {
    imports.seed({ status: "PROCESSING" });
    await expect(
      sut.execute({ accountId: "a", fileName: "x.csv", file: csv("e\n1") }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_IMPORT_RUNNING });
  });

  it("is not stopped by another account's import", async () => {
    imports.seed({ status: "PROCESSING", accountId: "b" });
    await expect(
      sut.execute({ accountId: "a", fileName: "x.csv", file: csv("e\n1") }),
    ).resolves.toBeDefined();
  });
});
