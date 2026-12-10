import { useTranslation } from "react-i18next";
import { useOpenHandoff } from "@/modules/ai-actions";
import { AgentBanner } from "@/shared/components/ui/AgentBanner";
import { useChatAssignee } from "@/modules/conversations/presentation/hooks/useChatAssignee";
import type { Chat } from "@/modules/conversations/domain/entities/Conversation";

interface ChatAgentBannerProps {
  chat: Pick<Chat, "id" | "assignee">;
}

/**
 * Above the composer while an agent answers the chat: who it is, and "Assumir
 * agora", which hands the chat to the user. Writing a message does the same
 * on the server. When the agent asked for a person, it says so, with the
 * agent's reason. Nothing is drawn for a chat with a person or with nobody
 * that no agent passed on.
 */
export function ChatAgentBanner({ chat }: ChatAgentBannerProps) {
  const { t } = useTranslation("conversations");
  const { assign, isSaving } = useChatAssignee(chat.id);
  const handoff = useOpenHandoff({ chatId: chat.id });
  const { assignee } = chat;
  const agent =
    handoff?.agent ?? (assignee?.type === "agent" ? assignee : null);
  if (!agent) return null;

  return (
    <AgentBanner
      agent={agent}
      title={t(handoff ? "assignee.handedOff" : "assignee.attending", {
        name: agent.name,
      })}
      description={
        handoff
          ? (handoff.reason ?? t("assignee.handedOffHint"))
          : t("assignee.attendingHint")
      }
      actionLabel={t("assignee.takeOver")}
      onAction={() => assign({ type: "user" })}
      isBusy={isSaving}
      dataCy="chat-agent-banner"
      actionDataCy="chat-take-over"
    />
  );
}
