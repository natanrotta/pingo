import { useState } from "react";
import { Flex, Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { ActivityKindFilter, ActivityTimeline } from "@/modules/activity";
import { useContactHistory } from "@/modules/contacts/application/query/useContactHistory";
import type { ContactHistoryKind } from "@/modules/contacts/domain/entities/Contact";

/** What happened to a contact, its deals and its chats, by kind. Read when
 *  the tab opens. */
export function ContactHistoryTab({ contactId }: { contactId: string }) {
  const { t } = useTranslation(["contacts", "activity"]);
  const [kind, setKind] = useState<ContactHistoryKind | null>(null);
  const query = useContactHistory(contactId, kind);

  return (
    <Stack gap="4">
      <Flex justify="flex-end">
        <ActivityKindFilter kind={kind} onChange={setKind} />
      </Flex>
      <ActivityTimeline
        query={query}
        emptyDescription={t(kind ? "activity:empty.filtered" : "historyEmpty")}
        showsDeals
      />
    </Stack>
  );
}
