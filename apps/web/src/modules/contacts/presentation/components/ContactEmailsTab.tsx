import { Box, Skeleton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { ContactEmailDTO } from "@pingo/shared-types";
import { useContactEmails } from "@/modules/contacts/application/query/useContactEmails";
import { FiMail } from "@/shared/components/icons";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { formatCreatedDate } from "@/shared/utils/date";

const dayTime = (iso: string) =>
  formatCreatedDate(iso, {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

/** The campaign e-mails the contact was sent, the newest first, and what it
 *  did with each: when, how many times, and what it clicked. */
export function ContactEmailsTab({ contactId }: { contactId: string }) {
  const { t } = useTranslation("contacts");
  const query = useContactEmails(contactId);

  if (query.isPending) {
    return (
      <Stack gap="2" data-cy="contact-emails-loading">
        <Skeleton h="14" borderRadius="lg" />
        <Skeleton h="14" borderRadius="lg" />
      </Stack>
    );
  }
  if (!query.data) {
    return (
      <EmptyState
        size="sm"
        icon={FiMail}
        title={t("emails.error.title")}
        description={t("emails.error.description")}
        actionLabel={t("emails.error.retry")}
        onAction={() => void query.refetch()}
      />
    );
  }
  if (query.data.length === 0) {
    return (
      <EmptyState
        size="sm"
        icon={FiMail}
        title={t("emails.empty.title")}
        description={t("emails.empty.description")}
      />
    );
  }
  return (
    <Stack as="ul" gap="4" listStyleType="none" data-cy="contact-emails">
      {query.data.map((email) => (
        <ContactEmailRow key={email.id} email={email} />
      ))}
    </Stack>
  );
}

function ContactEmailRow({ email }: { email: ContactEmailDTO }) {
  const { t } = useTranslation("contacts");
  return (
    <Box as="li" data-cy="contact-email">
      <Text textStyle="body" fontWeight="semibold" truncate>
        {email.campaignName}
      </Text>
      {email.subject ? (
        <Text textStyle="caption" color="text.secondary" truncate>
          {email.subject}
        </Text>
      ) : null}
      <Text textStyle="caption" color="text.secondary">
        {email.events
          .map(({ type, count, lastAt }) =>
            t(`emails.events.${type}`, { count, date: dayTime(lastAt) }),
          )
          .join(" · ")}
      </Text>
      {email.links.map((link) => (
        <Text key={link} textStyle="caption" color="text.muted" truncate>
          {link}
        </Text>
      ))}
    </Box>
  );
}
