import { DI_TOKENS } from "@core/container/tokens";
import { logger } from "@core/http/logger";
import { CONTACT_LINKS_BATCH, runContactLinks } from "./contact-links.job";

const registry = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (token: unknown) => registry.get(token) },
}));
vi.mock("@core/http/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn() },
}));

describe("runContactLinks", () => {
  const link = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    registry.set(DI_TOKENS.ContactsRepository, {
      linkPendingChatsInternal: link,
    });
  });

  it("walks every page of chats with no contact, from where the last one ended, past a chat that fails", async () => {
    const cursor = { createdAt: new Date("2026-01-01"), id: "c-500" };
    link
      .mockResolvedValueOnce({ linked: 499, failed: ["c-7"], next: cursor })
      .mockResolvedValueOnce({ linked: 12, failed: [], next: null });
    await runContactLinks();
    expect(link.mock.calls).toEqual([
      [null, CONTACT_LINKS_BATCH],
      [cursor, CONTACT_LINKS_BATCH],
    ]);
    expect(logger.info).toHaveBeenCalledExactlyOnceWith(
      { linked: 511 },
      "Chats linked to contacts",
    );
    // By its id only: no name, no phone.
    expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
      { chatId: "c-7" },
      "A chat could not be linked to its contact",
    );
  });

  it("says nothing when every chat already has its contact", async () => {
    link.mockResolvedValueOnce({ linked: 0, failed: [], next: null });
    await runContactLinks();
    expect(link).toHaveBeenCalledOnce();
    expect(logger.info).not.toHaveBeenCalled();
  });
});
