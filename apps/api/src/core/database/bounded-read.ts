import type { Prisma } from "@generated/prisma/client";
import { prisma } from "./prisma/prisma-client";
/** A search the client wrote can be made slow (a common word, a short piece
 *  of a name): it gives up instead of holding a connection. */
export const bounded = <T>(
  query: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> =>
  prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL statement_timeout = '4s'`;
    return query(tx);
  });
