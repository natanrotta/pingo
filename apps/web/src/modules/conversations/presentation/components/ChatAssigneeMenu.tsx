import { useMemo } from "react";
import { AssigneeMenu } from "@/shared/components/ui/AssigneeMenu";
import { useAgentsList } from "@/modules/ai-actions";
import { useUserAvatarRef } from "@/modules/auth";
import { useChatAssignee } from "@/modules/conversations/presentation/hooks/useChatAssignee";
import type { Chat } from "@/modules/conversations/domain/entities/Conversation";

interface ChatAssigneeMenuProps {
  chat: Pick<Chat, "id" | "assignee">;
}

/** Who answers the open chat, in its header: the user, an active agent or
 *  nobody. A choice is saved at once. */
export function ChatAssigneeMenu({ chat }: ChatAssigneeMenuProps) {
  const { data } = useAgentsList();
  // A chat goes to an active agent only.
  const agents = useMemo(
    () => (data ?? []).filter((agent) => agent.active),
    [data],
  );
  const { assign, isSaving } = useChatAssignee(chat.id);
  const userAvatarRef = useUserAvatarRef();
  return (
    <AssigneeMenu
      value={chat.assignee}
      agents={agents}
      userAvatarRef={userAvatarRef}
      onChange={assign}
      isBusy={isSaving}
      dataCy="chat-assignee"
    />
  );
}
