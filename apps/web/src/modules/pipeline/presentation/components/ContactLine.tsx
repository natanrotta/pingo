import { memo, type ReactNode } from "react";
import { Box, Text } from "@chakra-ui/react";
import { Avatar } from "@/components/ui/avatar";
import { type Contact, tagColorToken, tagTint } from "@/modules/contacts";
import { contactDetailOf } from "@/modules/pipeline/presentation/utils/contactPicker";
import { avatarColorOf } from "@/modules/pipeline/presentation/utils/dealCard";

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
  const color = avatarColorOf(contact.name);
  const detail = note ?? contactDetailOf(contact);
  return (
    <>
      <Avatar
        aria-hidden="true"
        name={contact.name}
        boxSize={size === "sm" ? "8" : "9"}
        flexShrink={0}
        fontSize="xs"
        fontWeight="600"
        bg={tagTint(color)}
        color={tagColorToken(color)}
      />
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
