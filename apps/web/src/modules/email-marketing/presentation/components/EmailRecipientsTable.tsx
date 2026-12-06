import { useMemo, useState } from "react";
import { Box, Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { EMAIL_RECIPIENT_STATUSES } from "@pingo/shared-types";
import {
  DataTable,
  type DataTableColumn,
} from "@/shared/components/ui/DataTable";
import { InlineSelect } from "@/shared/components/ui/InlineSelect";
import { Panel } from "@/shared/components/ui/Panel";
import { StatusBadge, type StatusTone } from "@/shared/components/ui/StatusBadge";
import { formatDateTime } from "@/shared/utils/date";
import { LoadMoreFooter } from "@/modules/contacts";
import type {
  EmailRecipient,
  EmailRecipientStatus,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { useEmailRecipients } from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";

const ALL = "all" as const;
const TONES: Record<EmailRecipientStatus, StatusTone> = {
  QUEUED: "neutral",
  SENDING: "info",
  SENT: "success",
  DELIVERED: "success",
  BOUNCED: "error",
  COMPLAINED: "error",
  FAILED: "error",
  SUPPRESSED: "warning",
  SKIPPED: "neutral",
};
const getRowId = (recipient: EmailRecipient) => recipient.id;

/** A campaign's recipients, by status, a page at a time. */
export function EmailRecipientsTable({ campaignId }: { campaignId: string }) {
  const { t } = useTranslation("emailMarketing");
  const [status, setStatus] = useState<EmailRecipientStatus | typeof ALL>(ALL);
  const query = useEmailRecipients(campaignId, status === ALL ? null : status);
  const rows = useMemo(
    () => query.data?.pages.flatMap((page) => page.recipients) ?? [],
    [query.data],
  );

  const columns = useMemo<DataTableColumn<EmailRecipient>[]>(
    () => [
      {
        key: "contact",
        header: t("recipients.contact"),
        width: "minmax(200px, 2fr)",
        render: (recipient) => (
          <Flex direction="column" minW={0}>
            <Text fontSize="sm" fontWeight="500" truncate>
              {recipient.name ?? t("recipients.deleted")}
            </Text>
            <Text fontSize="xs" color="text.muted" truncate>
              {recipient.email}
            </Text>
          </Flex>
        ),
      },
      {
        key: "status",
        header: t("recipients.status"),
        width: "minmax(160px, 1fr)",
        render: (recipient) => (
          <Flex direction="column" align="flex-start" gap="0.5" minW={0}>
            <StatusBadge
              status={TONES[recipient.status]}
              label={t(`recipients.statuses.${recipient.status}`)}
            />
            {recipient.error ? (
              <Text fontSize="xs" color="text.muted" truncate maxW="full">
                {t(`recipients.errors.${recipient.error}`, {
                  defaultValue: recipient.error,
                })}
              </Text>
            ) : null}
          </Flex>
        ),
      },
      {
        key: "sentAt",
        header: t("recipients.sentAt"),
        width: "160px",
        render: (recipient) => (
          <Text fontSize="sm" color="text.secondary">
            {recipient.sentAt ? formatDateTime(recipient.sentAt) : "—"}
          </Text>
        ),
      },
    ],
    [t],
  );

  return (
    <Panel
      title={t("recipients.title")}
      actions={
        <InlineSelect<EmailRecipientStatus | typeof ALL>
          value={status}
          onChange={setStatus}
          ariaLabel={t("recipients.statusFilter")}
          options={[
            { value: ALL, label: t("recipients.all") },
            ...EMAIL_RECIPIENT_STATUSES.map((value) => ({
              value,
              label: t(`recipients.statuses.${value}`),
            })),
          ]}
        />
      }
    >
      <Box>
        <DataTable
          columns={columns}
          rows={rows}
          getRowId={getRowId}
          ariaLabel={t("recipients.title")}
          minWidth="560px"
          empty={
            <Text px="5" py="6" fontSize="sm" color="text.muted">
              {query.isPending ? "" : t("recipients.none")}
            </Text>
          }
          footer={
            query.hasNextPage ? (
              <LoadMoreFooter
                isLoading={query.isFetchingNextPage}
                onLoadMore={() => void query.fetchNextPage()}
              />
            ) : null
          }
        />
      </Box>
    </Panel>
  );
}
