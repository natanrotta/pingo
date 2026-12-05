import { useState } from "react";
import { Button, Flex, useDisclosure } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { ContactDrawer } from "@/modules/contacts/presentation/components/ContactDrawer";
import { ContactTagsCell } from "@/modules/contacts/presentation/components/ContactTagsCell";
import { TagsDrawer } from "@/modules/contacts/presentation/components/TagsDrawer";
import { useContact } from "@/modules/contacts/presentation/hooks/useContacts";
import { useTags } from "@/modules/contacts/presentation/hooks/useTags";

interface ChatContactProps {
  /** The contact a chat is with. */
  contactId: string;
}

/**
 * The contact of a chat, in its header: its tags, and the drawer of the
 * contact to see and change it. Saving refreshes the chats too, which show
 * the contact's name. Nothing while it loads, or when it was deleted.
 */
export function ChatContact({ contactId }: ChatContactProps) {
  const { t } = useTranslation("contacts");
  const contactQuery = useContact(contactId);
  const contactDrawer = useDisclosure();
  const tagsDrawer = useDisclosure();
  const tagsQuery = useTags(contactDrawer.open || tagsDrawer.open);
  // A new drawer for each opening: the form starts from the contact.
  const [opening, setOpening] = useState(0);
  const contact = contactQuery.data;
  if (!contact) return null;

  const open = () => {
    setOpening((current) => current + 1);
    contactDrawer.onOpen();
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
      <ContactDrawer
        key={opening}
        isOpen={contactDrawer.open}
        onClose={contactDrawer.onClose}
        contact={contact}
        tags={tagsQuery.data ?? []}
        areTagsLoaded={tagsQuery.isSuccess}
        onManageTags={tagsDrawer.onOpen}
      />
      <TagsDrawer
        isOpen={tagsDrawer.open}
        onClose={tagsDrawer.onClose}
        tags={tagsQuery.data ?? []}
        isLoading={tagsQuery.isLoading}
      />
    </Flex>
  );
}
