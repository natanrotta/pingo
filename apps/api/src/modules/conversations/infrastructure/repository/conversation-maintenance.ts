import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
/** Little enough to change in a moment: a long update holds back who writes. */
const RAW_BATCH = 2000;
export async function clearRawInternal(before: Date): Promise<number> {
  try {
    let total = 0;
    for (;;) {
      // Only the message is locked, never its chat, and never one in use.
      const cleared = await prisma.$executeRaw`
          UPDATE message SET raw = NULL
          WHERE id IN (
            SELECT m.id FROM message m
            WHERE m.raw IS NOT NULL
              AND m.created_at < ${before}
              -- A file too large to store is read live, from what raw says.
              AND (NOT m.has_media
                OR m.media_status IN ('STORED', 'UNAVAILABLE')
                OR (m.media_status = 'NOT_STORED' AND m.content_type = 'mention'))
            LIMIT ${RAW_BATCH}
            FOR UPDATE OF m SKIP LOCKED)`;
      total += cleared;
      if (cleared < RAW_BATCH) break;
    }
    for (;;) {
      // What a send sent, once nothing can send it any more. From then on
      // it cannot be sent again either.
      const cleared = await prisma.$executeRaw`
          UPDATE message SET outgoing = NULL
          WHERE id IN (
            SELECT m.id FROM message m
            WHERE m.outgoing IS NOT NULL
              AND m.created_at < ${before}
              AND m.status NOT IN ('PENDING', 'SENDING', 'UNCERTAIN')
            LIMIT ${RAW_BATCH}
            FOR UPDATE OF m SKIP LOCKED)`;
      total += cleared;
      if (cleared < RAW_BATCH) return total;
    }
  } catch (error) {
    throw mapPrismaError(error);
  }
}
