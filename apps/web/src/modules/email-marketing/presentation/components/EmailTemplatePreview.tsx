import { memo, useMemo } from "react";
import { chakra, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { renderEmailSubject } from "@pingo/shared-types";
import type { Contact } from "@/modules/contacts";
import { EmailPreview, type PreviewDevice } from "./EmailPreview";
import { PreviewContactSelect } from "./PreviewContactSelect";
import { useMyEmailData } from "@/modules/email-marketing/presentation/hooks/useMyEmailData";

interface EmailTemplatePreviewProps {
  subject: string;
  html: string;
  device: PreviewDevice;
  /** Whose data it shows; `null` for the member's own. */
  contact: Contact | null;
  onContactChange: (contact: Contact | null) => void;
}

/** The subject and the e-mail as one person gets them. */
export const EmailTemplatePreview = memo(function EmailTemplatePreview({
  subject,
  html,
  device,
  contact,
  onContactChange,
}: EmailTemplatePreviewProps) {
  const { t } = useTranslation("emailMarketing");
  const me = useMyEmailData();
  const person = useMemo(
    () =>
      contact
        ? {
            name: contact.name,
            email: contact.email,
            phone: contact.phone?.e164 ?? null,
          }
        : me,
    [contact, me],
  );
  return (
    <Stack gap="2">
      <Flex align="center" justify="space-between" gap="2">
        <Text fontSize="sm" color="text.secondary" truncate>
          <chakra.span fontWeight="600" color="text.primary">
            {t("editor.subject")}:
          </chakra.span>{" "}
          {renderEmailSubject(subject, person) || "—"}
        </Text>
        <PreviewContactSelect value={contact} onChange={onContactChange} />
      </Flex>
      <EmailPreview
        html={html}
        contact={person}
        device={device}
        title={t("editor.previewTitle")}
      />
    </Stack>
  );
});
