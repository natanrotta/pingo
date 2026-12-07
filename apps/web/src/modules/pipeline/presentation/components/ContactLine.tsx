import { memo, type ReactNode } from "react";
import { Box, Text } from "@chakra-ui/react";
import type { Contact } from "@/modules/contacts";
import { contactDetailOf } from "@/modules/pipeline/presentation/utils/contactPicker";
import { ContactAvatar } from "./ContactAvatar";

interface ContactLineProps {
  contact: Contact;
  /** In place of the e-mail or phone (it is already in the origin). */
  note?: ReactNode;
  /** `sm`: a row of a list; `md`: the chosen one in its field. */
  size?: "sm" | "md";
}

/** A contact as the board shows it: a tinted avatar, its name and, under it,
 *  its e-mail or phone. */
export const ContactLine = memo(function ContactLine({ contact, note, size = "md" }: ContactLineProps) {
  const detail = note ?? contactDetailOf(contact);
  return (
    <>
      <ContactAvatar name={contact.name} avatarRef={contact.avatarRef} size={size} />
      <Box flex="1" minW={0}>
        <Text fontSize="sm" fontWeight="semibold" color="text.primary" lineHeight="1.35" truncate>
          {contact.name}
        </Text>
        {detail ? (
          <Text fontSize="xs" color="text.muted" lineHeight="1.4" truncate>
            {detail}
          </Text>
        ) : null}
      </Box>
    </>
  );
});
