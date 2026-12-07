import { InMemoryContactImportsRepository } from "@modules/contacts/test/in-memory-contact-imports.repository";
import {
  DiscardStaleContactImportsUseCase,
  PENDING_IMPORT_TTL_MS,
} from "./discard-stale-contact-imports.use-case";

describe("DiscardStaleContactImportsUseCase", () => {
  it("drops only the uploads left waiting past their time", async () => {
    const imports = new InMemoryContactImportsRepository();
    const sut = new DiscardStaleContactImportsUseCase(imports);
    const now = Date.UTC(2027, 0, 8, 12);
    const old = new Date(now - PENDING_IMPORT_TTL_MS - 1);
    const stale = imports.seed({ createdAt: old, file: new Uint8Array([1]) });
    const fresh = imports.seed({ createdAt: new Date(now - 1000) });
    const running = imports.seed({ status: "PROCESSING", createdAt: old });

    await expect(sut.execute(now)).resolves.toBe(1);
    expect(await imports.findById("a", stale.id)).toBeNull();
    expect(await imports.findById("a", fresh.id)).not.toBeNull();
    expect(await imports.findById("a", running.id)).not.toBeNull();
  });
});
