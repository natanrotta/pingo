import { useState } from "react";
import { Button, Flex, useDisclosure } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { ContactModal } from "@/modules/contacts/presentation/components/ContactModal";
import { ContactTagsCell } from "@/modules/contacts/presentation/components/ContactTagsCell";
import { useContact } from "@/modules/contacts/presentation/hooks/useContacts";
import { useTags } from "@/modules/contacts/presentation/hooks/useTags";

interface ChatContactProps {
  /** The contact a chat is with. */
  contactId: string;
}

/**
 * The contact of a chat, in its header: its tags, and the modal of the
 * contact to see and change it. Saving refreshes the chats too, which show
 * the contact's name. Nothing while it loads, or when it was deleted.
 */
export function ChatContact({ contactId }: ChatContactProps) {
  const { t } = useTranslation("contacts");
  const contactQuery = useContact(contactId);
  const contactModal = useDisclosure();
  const tagsQuery = useTags(contactModal.open);
  // A new modal for each opening: the form starts from the contact.
  const [opening, setOpening] = useState(0);
  const contact = contactQuery.data;
  if (!contact) return null;

  const open = () => {
    setOpening((current) => current + 1);
    contactModal.onOpen();
  };
  return (
    <Flex align="center" gap="2" minW={0} data-cy="chat-contact">
      {contact.tags.length > 0 ? (
        <Flex
          role="group"
          aria-label={t("chat.tags")}
          minW={0}
          display={{ base: "none", md: "flex" }}
        >
          <ContactTagsCell tags={contact.tags} />
        </Flex>
      ) : null}
      <Button
        size="xs"
        variant="outline"
        flexShrink={0}
        onClick={open}
        aria-label={t("chat.openNamed", { name: contact.name })}
        data-cy="chat-contact-open"
      >
        {t("chat.open")}
      </Button>
      <ContactModal
        key={opening}
        isOpen={contactModal.open}
        onClose={contactModal.onClose}
        contact={contact}
        tags={tagsQuery.data ?? []}
        areTagsLoaded={tagsQuery.isSuccess}
      />
    </Flex>
  );
}
