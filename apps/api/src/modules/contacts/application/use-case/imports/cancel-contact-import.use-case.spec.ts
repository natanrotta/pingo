import { InMemoryContactImportsRepository } from "@modules/contacts/test/in-memory-contact-imports.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { CancelContactImportUseCase } from "./cancel-contact-import.use-case";

describe("CancelContactImportUseCase", () => {
  let imports: InMemoryContactImportsRepository;
  let sut: CancelContactImportUseCase;

  beforeEach(() => {
    imports = new InMemoryContactImportsRepository();
    sut = new CancelContactImportUseCase(imports);
  });

  it("cancels one running and tells it", async () => {
    const { id } = imports.seed({ status: "PROCESSING" });
    await expect(sut.execute("a", id)).resolves.toMatchObject({
      status: "CANCELED",
    });
    expect(imports.told.map((item) => item.status)).toEqual(["CANCELED"]);
  });

  it("drops one waiting to start", async () => {
    const { id } = imports.seed({ status: "PENDING" });
    await expect(sut.execute("a", id)).resolves.toBeNull();
    expect(await imports.findById("a", id)).toBeNull();
  });

  it("stops one that started while it was being dropped", async () => {
    const { id } = imports.seed({ status: "PENDING" });
    vi.spyOn(imports, "remove").mockImplementationOnce(async () => {
      await imports.start("a", id, { Email: "email" });
      return false;
    });
    await expect(sut.execute("a", id)).resolves.toMatchObject({
      status: "CANCELED",
    });
  });

  it("leaves one that ended as it is", async () => {
    const { id } = imports.seed({ status: "COMPLETED" });
    await expect(sut.execute("a", id)).resolves.toMatchObject({
      status: "COMPLETED",
    });
  });

  it("is a 404 for another account's import", async () => {
    const { id } = imports.seed({ status: "PROCESSING", accountId: "b" });
    await expect(sut.execute("a", id)).rejects.toMatchObject({
      code: ErrorCodes.CONTACT_IMPORT_NOT_FOUND,
    });
  });
});
