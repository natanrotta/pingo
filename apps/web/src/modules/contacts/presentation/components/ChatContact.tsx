import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ContactModal } from "@/modules/contacts/presentation/components/ContactModal";
import { useContact } from "@/modules/contacts/presentation/hooks/useContacts";
import { useTags } from "@/modules/contacts/presentation/hooks/useTags";
import { FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";

const CONVERSATION_TAB = "conversation";

interface ChatContactProps {
  /** The contact the chat is with; `null` for a group, or a person not
   *  linked to one yet. */
  contactId: string | null;
  isOpen: boolean;
  onClose: () => void;
  /** The chat's own tab ("Conversa"): its channel, device and window. */
  conversation: ReactNode;
  /** The tab's label. */
  conversationLabel: string;
}

/**
 * "Contato do chat": the chat's contact, to see and change it (Contato), its
 * deals (Negócios) and the chat itself (Conversa). A chat with no contact, or
 * whose contact was deleted or cannot be read, shows only the conversation.
 * Saving refreshes the chats too, which show the contact's name. Mount one
 * per opening (`key`): the form starts from the contact.
 */
export function ChatContact({
  contactId,
  isOpen,
  onClose,
  conversation,
  conversationLabel,
}: ChatContactProps) {
  const { t } = useTranslation("contacts");
  const contactQuery = useContact(contactId);
  const tagsQuery = useTags(isOpen && contactId !== null);
  const contact = contactQuery.data;

  if (contact) {
    return (
      <ContactModal
        isOpen={isOpen}
        onClose={onClose}
        contact={contact}
        tags={tagsQuery.data ?? []}
        areTagsLoaded={tagsQuery.isSuccess}
        title={t("chat.title")}
        extraTabs={[
          {
            value: CONVERSATION_TAB,
            label: conversationLabel,
            content: conversation,
          },
        ]}
      />
    );
  }
  // While the contact loads, the conversation is already there to read.
  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t("chat.title")}
      size="lg"
      isTabbed
      hideFooter
      cancelActionIcon={<FiX aria-hidden />}
    >
      {conversation}
    </AppModal>
  );
}
