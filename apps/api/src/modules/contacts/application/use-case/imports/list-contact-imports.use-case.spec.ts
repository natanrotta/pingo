import { InMemoryContactImportsRepository } from "@modules/contacts/test/in-memory-contact-imports.repository";
import { ListContactImportsUseCase } from "./list-contact-imports.use-case";

describe("ListContactImportsUseCase", () => {
  it("lists the ones that started, the most recent first, a page at a time", async () => {
    const imports = new InMemoryContactImportsRepository();
    const sut = new ListContactImportsUseCase(imports);
    const first = imports.seed({ status: "COMPLETED" });
    imports.seed({ status: "PENDING" });
    const second = imports.seed({ status: "FAILED" });
    const third = imports.seed({ status: "PROCESSING" });
    imports.seed({ status: "COMPLETED", accountId: "b" });

    const page = await sut.execute({ accountId: "a", limit: 2 });
    expect(page.imports.map((item) => item.id)).toEqual([third.id, second.id]);
    expect(page.nextCursor).not.toBeNull();

    const next = await sut.execute({
      accountId: "a",
      limit: 2,
      cursor: page.nextCursor ?? undefined,
    });
    expect(next.imports.map((item) => item.id)).toEqual([first.id]);
    expect(next.nextCursor).toBeNull();
  });
});
