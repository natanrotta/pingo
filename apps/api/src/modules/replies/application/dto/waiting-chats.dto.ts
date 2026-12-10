import { z } from "zod";
import { chatRefField } from "@modules/conversations/application/dto/conversation.dto";

/** Each chat comes with its messages, so a page is small. */
export const MAX_WAITING_CHATS = 20;

export const WAITING_GROUPS_FILTERS = ["only", "exclude"] as const;
export type WaitingGroupsFilter = (typeof WAITING_GROUPS_FILTERS)[number];

export const ListWaitingChatsDTOSchema = z
  .object({
    limit: z.number().int().min(1).max(MAX_WAITING_CHATS).default(10),
    /** Only the groups, or only the conversations with one person. Without
     *  it, both. */
    groups: z.enum(WAITING_GROUPS_FILTERS).optional(),
  })
  .strict();

export const DismissWaitingChatDTOSchema = z
  .object({
    chatJid: chatRefField,
    /** The newest message the caller read. */
    lastMessageId: z.string().uuid(),
  })
  .strict();

export type ListWaitingChatsDTO = z.infer<typeof ListWaitingChatsDTOSchema>;
export type DismissWaitingChatDTO = z.infer<typeof DismissWaitingChatDTOSchema>;
