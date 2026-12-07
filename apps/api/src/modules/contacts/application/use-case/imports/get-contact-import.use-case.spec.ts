import { InMemoryContactImportsRepository } from "@modules/contacts/test/in-memory-contact-imports.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { GetContactImportUseCase } from "./get-contact-import.use-case";

describe("GetContactImportUseCase", () => {
  it("reads one of the account and 404s another's", async () => {
    const imports = new InMemoryContactImportsRepository();
    const sut = new GetContactImportUseCase(imports);
    const mine = imports.seed({ status: "COMPLETED" });
    const theirs = imports.seed({ status: "COMPLETED", accountId: "b" });
    await expect(sut.execute("a", mine.id)).resolves.toMatchObject({
      id: mine.id,
    });
    await expect(sut.execute("a", theirs.id)).rejects.toMatchObject({
      code: ErrorCodes.CONTACT_IMPORT_NOT_FOUND,
    });
  });
});
