import { useTranslation } from "react-i18next";
import { AgentBanner } from "@/shared/components/ui/AgentBanner";
import { useChatAssignee } from "@/modules/conversations/presentation/hooks/useChatAssignee";
import type { Chat } from "@/modules/conversations/domain/entities/Conversation";

interface ChatAgentBannerProps {
  chat: Pick<Chat, "id" | "assignee">;
}

/**
 * Above the composer while an agent answers the chat: who it is, and "Assumir
 * agora", which hands the chat to the user. Writing a message does the same
 * on the server. Nothing is drawn for a chat with a person or with nobody.
 */
export function ChatAgentBanner({ chat }: ChatAgentBannerProps) {
  const { t } = useTranslation("conversations");
  const { assign, isSaving } = useChatAssignee(chat.id);
  const { assignee } = chat;
  if (assignee?.type !== "agent") return null;

  return (
    <AgentBanner
      agent={assignee}
      title={t("assignee.attending", { name: assignee.name })}
      description={t("assignee.attendingHint")}
      actionLabel={t("assignee.takeOver")}
      onAction={() => assign({ type: "user" })}
      isBusy={isSaving}
      dataCy="chat-agent-banner"
      actionDataCy="chat-take-over"
    />
  );
}
