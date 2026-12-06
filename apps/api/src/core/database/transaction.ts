import type { Prisma } from "@generated/prisma/client";
import { prisma } from "./prisma/prisma-client";
import { isDeadlock } from "./prisma/prisma-error-mapper";

const ATTEMPTS = 3;

/**
 * Runs `run` again when Postgres undid it to break a deadlock, up to three
 * times. Only for work that is all in the database: it starts over from the
 * beginning.
 */
export async function retryDeadlock<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (attempt >= ATTEMPTS || !isDeadlock(error)) throw error;
    }
  }
}

/**
 * A transaction that writes a person chat and links its contact
 * (`linkWhatsAppChat`, `personChat`): it locks the chat before the contacts and their other
 * chats, so a merge running at the same time can deadlock with it, and it is
 * tried again, as the connector's `inTx` does.
 */
export const inTransaction = <T>(
  run: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> => retryDeadlock(() => prisma.$transaction(run));
