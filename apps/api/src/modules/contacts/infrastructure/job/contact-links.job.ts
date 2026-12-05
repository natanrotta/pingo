import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { logger } from "@core/http/logger";
import type {
  IContactsRepository,
  PendingChatCursor,
} from "@modules/contacts/domain/repository/contacts-repository.interface";

/** How often the loop looks for person chats with no contact. */
export const CONTACT_LINKS_INTERVAL_MS = 60_000;
/** Chats read at once; each is linked in its own transaction. */
export const CONTACT_LINKS_BATCH = 500;

/**
 * The contacts loop: links to their contacts the person chats that have none,
 * which the writers left behind (the chats written before contacts existed, or
 * by a connector of the previous version). It walks every such chat once a
 * round, in pages, and is safe to run again and in several processes: a chat
 * already linked is not read, and one that another transaction holds waits for
 * the next round. A chat with no identifier to resolve is never read; one
 * whose link throws is logged by its id and tried again the next round,
 * without holding back the others.
 */
export async function runContactLinks(): Promise<void> {
  const contacts = container.resolve<IContactsRepository>(
    DI_TOKENS.ContactsRepository,
  );
  let linked = 0;
  let after: PendingChatCursor | null = null;
  do {
    const page = await contacts.linkPendingChatsInternal(
      after,
      CONTACT_LINKS_BATCH,
    );
    linked += page.linked;
    for (const chatId of page.failed) {
      logger.warn({ chatId }, "A chat could not be linked to its contact");
    }
    after = page.next;
  } while (after);
  if (linked > 0) logger.info({ linked }, "Chats linked to contacts");
}
