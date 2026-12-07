import { InMemoryContactImportsRepository } from "@modules/contacts/test/in-memory-contact-imports.repository";
import { GetActiveContactImportUseCase } from "./get-active-contact-import.use-case";

describe("GetActiveContactImportUseCase", () => {
  it("is the one running of the account, or null", async () => {
    const imports = new InMemoryContactImportsRepository();
    const sut = new GetActiveContactImportUseCase(imports);
    imports.seed({ status: "PROCESSING", accountId: "b" });
    imports.seed({ status: "PENDING" });
    await expect(sut.execute("a")).resolves.toBeNull();
    const running = imports.seed({ status: "PROCESSING" });
    await expect(sut.execute("a")).resolves.toMatchObject({ id: running.id });
  });
});
