import { prisma } from "@core/database/prisma/prisma-client";
import { reactionEmojiOf } from "@core/database/save-message-reaction";
import type { MessageReaction } from "@modules/conversations/domain/entity/chat-message.entity";

export const reactionKey = (chatId: string, waMessageId: string): string =>
  `${chatId}\u0000${waMessageId}`;

interface ReactionRow {
  chat_id: string;
  target_wa_message_id: string;
  from_me: boolean;
  sender_name: string | null;
  occurred_at: Date;
  content: string;
}

// Collapse superseded reactions in Postgres, before transferring the page.
// The last row can be a removal, so decode and filter the emoji only after
// selecting the winner. Preserve the order of each person's latest change.
export async function pageReactions(
  accountId: string,
  rows: readonly { chat_id: string; wa_message_id: string | null }[],
) {
  const reactions = new Map<string, MessageReaction[]>();
  const targets = rows.flatMap((row) =>
    row.wa_message_id === null
      ? []
      : [{ chat: row.chat_id, id: row.wa_message_id }],
  );
  if (!targets.length) return reactions;
  const found = await prisma.$queryRaw<ReactionRow[]>`
    WITH candidates AS (
      SELECT m.chat_id, m.target_wa_message_id, m.type='OUTBOUND' AS from_me,
             CASE WHEN c.is_group AND m.type<>'OUTBOUND' THEN coalesce(m.sender_jid,'') ELSE '' END AS sender,
             m.sender_name, m.occurred_at, m.created_at, m.id, m.content
      FROM unnest(${targets.map((t) => t.chat)}::text[], ${targets.map((t) => t.id)}::text[]) AS t(chat_id, target_id)
      JOIN message m ON m.chat_id=t.chat_id AND m.target_wa_message_id=t.target_id
      JOIN chat c ON c.id=m.chat_id
      WHERE m.account_id=${accountId} AND m.content_type='reaction'
        AND (m.status IS NULL OR m.status NOT IN ('PENDING','SENDING','FAILED','UNCERTAIN'))
    ), latest AS (
      SELECT DISTINCT ON (chat_id,target_wa_message_id,from_me,sender) *
      FROM candidates
      ORDER BY chat_id,target_wa_message_id,from_me,sender,occurred_at DESC,created_at DESC,id DESC
    )
    SELECT chat_id,target_wa_message_id,from_me,sender_name,occurred_at,content
    FROM latest ORDER BY occurred_at,created_at,id`;
  for (const row of found) {
    const emoji = reactionEmojiOf(row.content);
    if (!emoji) continue;
    const key = reactionKey(row.chat_id, row.target_wa_message_id);
    const group = reactions.get(key) ?? [];
    group.push({
      emoji,
      fromMe: row.from_me,
      senderName: row.sender_name,
      reactedAt: row.occurred_at,
    });
    reactions.set(key, group);
  }
  return reactions;
}
