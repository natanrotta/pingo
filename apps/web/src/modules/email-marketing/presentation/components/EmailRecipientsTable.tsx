import { useMemo, useState } from "react";
import { Box, Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  EMAIL_RECIPIENT_ENGAGEMENTS,
  EMAIL_RECIPIENT_STATUSES,
} from "@pingo/shared-types";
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
import {
  useEmailRecipients,
  type EmailRecipientFilter,
} from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";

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

/** A campaign's recipients, by status or by who opened / clicked, a page at
 *  a time. */
export function EmailRecipientsTable({ campaignId }: { campaignId: string }) {
  const { t } = useTranslation("emailMarketing");
  const [filter, setFilter] = useState<EmailRecipientFilter | typeof ALL>(ALL);
  const query = useEmailRecipients(campaignId, filter === ALL ? null : filter);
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
        key: "engagement",
        header: t("recipients.engagement"),
        width: "minmax(170px, 1fr)",
        render: (recipient) => {
          const lines = [
            recipient.clickedAt
              ? t("recipients.clickedOn", { date: formatDateTime(recipient.clickedAt) })
              : null,
            recipient.openedAt
              ? t("recipients.openedOn", { date: formatDateTime(recipient.openedAt) })
              : null,
            !recipient.openedAt && recipient.deliveredAt
              ? t("recipients.deliveredOn", {
                  date: formatDateTime(recipient.deliveredAt),
                })
              : null,
          ].filter((line): line is string => line !== null);
          return (
            <Flex direction="column" minW={0}>
              {lines.length === 0 ? (
                <Text fontSize="sm" color="text.muted">
                  —
                </Text>
              ) : (
                lines.map((line) => (
                  <Text key={line} fontSize="xs" color="text.secondary" truncate>
                    {line}
                  </Text>
                ))
              )}
            </Flex>
          );
        },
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
        <InlineSelect<EmailRecipientFilter | typeof ALL>
          value={filter}
          onChange={setFilter}
          ariaLabel={t("recipients.statusFilter")}
          options={[
            { value: ALL, label: t("recipients.all") },
            ...EMAIL_RECIPIENT_ENGAGEMENTS.map((value) => ({
              value,
              label: t(`recipients.engaged.${value}`),
            })),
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
          minWidth="760px"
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
