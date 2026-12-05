import type { Prisma } from "@generated/prisma/client";

/**
 * `message.created_at` is when a message was stored, and never the start of
 * its transaction, which is what the column's default (`now()`) gives.
 * `replies` compares it with when a chat was announced or dismissed
 * (`chat.announced_at`, `chat.dismissed_at`), with the chat locked: a message
 * whose transaction began before that, and that was stored after it, would be
 * taken as already announced or dismissed. So every insert of a `message`
 * writes it, after the chat is locked: `clock_timestamp()` in its SQL, or
 * `storedAt` for an insert through the Prisma client. The
 * connector does the same (`insertMessage`, in
 * `apps/connector/internal/db/messages.go`).
 *
 * The insert also locks the chat itself (the trigger `message_live_chat`,
 * `FOR NO KEY UPDATE`, which refuses a message for a deleted chat). For a
 * writer that locked the chat first this changes nothing. One that did not (a
 * reaction or a delete for everyone of the outbox) waits there for whoever
 * holds the chat, with its `created_at` read before: accepted, since such a
 * carrier is no message of the chat and `replies` never counts it.
 */
export async function storedAt(tx: Prisma.TransactionClient): Promise<Date> {
  const [row] = await tx.$queryRaw<{ at: Date }[]>`
    SELECT clock_timestamp()::timestamp(3) AS at`;
  return row!.at;
}
