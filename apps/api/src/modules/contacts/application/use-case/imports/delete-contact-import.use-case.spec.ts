import { InMemoryContactImportsRepository } from "@modules/contacts/test/in-memory-contact-imports.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { DeleteContactImportUseCase } from "./delete-contact-import.use-case";

describe("DeleteContactImportUseCase", () => {
  let imports: InMemoryContactImportsRepository;
  let sut: DeleteContactImportUseCase;

  beforeEach(() => {
    imports = new InMemoryContactImportsRepository();
    sut = new DeleteContactImportUseCase(imports);
  });

  it("removes one that ended from the history", async () => {
    const { id } = imports.seed({ status: "FAILED" });
    await sut.execute("a", id);
    expect(await imports.findById("a", id)).toBeNull();
  });

  it("refuses one running", async () => {
    const { id } = imports.seed({ status: "PROCESSING" });
    await expect(sut.execute("a", id)).rejects.toMatchObject({
      code: ErrorCodes.CONTACT_IMPORT_RUNNING,
    });
  });

  it("is a 404 for another account's import", async () => {
    const { id } = imports.seed({ status: "COMPLETED", accountId: "b" });
    await expect(sut.execute("a", id)).rejects.toMatchObject({
      code: ErrorCodes.CONTACT_IMPORT_NOT_FOUND,
    });
  });
});
