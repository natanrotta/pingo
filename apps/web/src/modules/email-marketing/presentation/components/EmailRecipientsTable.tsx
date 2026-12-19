import { useRetryBlocked } from "@/shared/hooks/useRetryBlocked";
import { retryDeadline } from "@/core/errors/AppError";
import { useRecipientPage } from "../hooks/useRecipientPage";
import { useMemo, useState } from "react";
import { Box, Flex, IconButton, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  EMAIL_CAMPAIGN_LIMITS,
  EMAIL_RECIPIENT_ENGAGEMENTS,
  EMAIL_RECIPIENT_STATUSES,
} from "@pingo/shared-types";
import {
  FiChevronLeft,
  FiChevronRight,
  FiCircleDot,
  FiSearch,
} from "@/shared/components/icons";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { ChatAvatar } from "@/shared/components/ui/ChatAvatar";
import {
  DataTable,
  type DataTableColumn,
} from "@/shared/components/ui/DataTable";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { FilterMenu } from "@/shared/components/ui/FilterMenu";
import {
  StatusBadge,
  type StatusTone,
} from "@/shared/components/ui/StatusBadge";
import { formatTime } from "@/shared/utils/date";
import type {
  EmailCampaign,
  EmailRecipient,
  EmailRecipientStatus,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";
import {
  useEmailRecipients,
  type EmailRecipientFilter,
} from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";
import { shortDayTime } from "@/modules/email-marketing/presentation/utils/campaignDisplay";
import { pageOf } from "@/modules/email-marketing/presentation/utils/recipientsPage";
import { useDebounce } from "@/shared/hooks/useDebounce";

const ALL = "all";
const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;
const TONES: Record<EmailRecipientStatus, StatusTone> = {
  QUEUED: "neutral",
  SENDING: "info",
  SENT: "info",
  DELIVERED: "success",
  BOUNCED: "error",
  COMPLAINED: "error",
  FAILED: "error",
  SUPPRESSED: "warning",
  SKIPPED: "neutral",
};
const getRowId = (recipient: EmailRecipient) => recipient.id;

/** Contatos of a campaign: searched by name or e-mail (on the API), by
 *  status or by who opened / clicked, a page of ten at a time. */
export function EmailRecipientsTable({
  campaign,
}: {
  campaign: EmailCampaign;
}) {
  const { t } = useTranslation("emailMarketing");
  const [filter, setFilter] = useState<EmailRecipientFilter | typeof ALL>(ALL);
  const [search, setSearch] = useState("");
  const term = useDebounce(
    search.trim().slice(0, EMAIL_CAMPAIGN_LIMITS.search),
    SEARCH_DEBOUNCE_MS,
  );
  const query = useEmailRecipients(
    campaign.id,
    filter === ALL ? null : filter,
    term,
  );
  const { page, previous, next } = useRecipientPage(
    JSON.stringify([campaign.id, filter, term]),
  );
  const blocked = useRetryBlocked(retryDeadline(query));
  const rows = useMemo(
    () => query.data?.pages.flatMap((item) => item.recipients) ?? [],
    [query.data],
  );
  // Every recipient is known only without a filter, the API's own count.
  const total = filter === ALL && !term ? campaign.counts.total : rows.length;
  // A live update keeps only the first page loaded: a later page then shows
  // the last one on hand.
  const current = Math.min(
    page,
    Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1),
  );
  const view = pageOf(
    rows.length,
    total,
    current,
    PAGE_SIZE,
    Boolean(query.hasNextPage),
  );
  const goNext = () =>
    next(
      current,
      (current + 1) * PAGE_SIZE >= rows.length && query.hasNextPage
        ? () => query.fetchNextPage()
        : undefined,
    );

  const columns = useMemo<DataTableColumn<EmailRecipient>[]>(
    () => [
      {
        key: "contact",
        header: t("recipients.contact"),
        width: "minmax(220px, 2.2fr)",
        render: (recipient) => (
          <Flex align="center" gap="3" minW={0}>
            <ChatAvatar name={recipient.name ?? recipient.email} size="md" />
            <Flex direction="column" minW={0} lineHeight="1.35">
              <Text fontSize="sm" fontWeight="500" truncate>
                {recipient.name ?? t("recipients.deleted")}
              </Text>
              <Text fontSize="xs" color="text.muted" truncate>
                {recipient.email}
              </Text>
            </Flex>
          </Flex>
        ),
      },
      {
        key: "status",
        header: t("recipients.status"),
        width: "minmax(130px, 1fr)",
        render: (recipient) => (
          <StatusBadge
            status={TONES[recipient.status]}
            label={t(`recipients.statuses.${recipient.status}`)}
            title={
              recipient.error
                ? t(`recipients.errors.${recipient.error}`, {
                    defaultValue: recipient.error,
                  })
                : undefined
            }
          />
        ),
      },
      {
        key: "opened",
        header: t("recipients.opened"),
        width: "80px",
        render: (recipient) => (
          <Text
            fontSize="sm"
            color="text.secondary"
            fontVariantNumeric="tabular-nums"
          >
            {recipient.openedAt ? formatTime(recipient.openedAt) : "—"}
          </Text>
        ),
      },
      {
        key: "clicked",
        header: t("recipients.clicked"),
        width: "80px",
        render: (recipient) => (
          <Text
            fontSize="sm"
            color={recipient.clickedAt ? "tag.pink" : "text.secondary"}
            fontVariantNumeric="tabular-nums"
          >
            {recipient.clickedAt ? formatTime(recipient.clickedAt) : "—"}
          </Text>
        ),
      },
      {
        key: "sentAt",
        header: t("recipients.sentAt"),
        width: "120px",
        align: "end",
        render: (recipient) => (
          <Text
            fontSize="sm"
            color="text.secondary"
            fontVariantNumeric="tabular-nums"
          >
            {recipient.sentAt ? shortDayTime(recipient.sentAt) : "—"}
          </Text>
        ),
      },
    ],
    [t],
  );

  // The list scrolls between the filters and the pages, which stay at the
  // bottom of the modal whatever the number of rows.
  return (
    <Flex direction="column" flex="1" minH="0">
      <Flex align="center" gap="3" px="6" py="3" wrap="wrap" flexShrink={0}>
        <Box w={{ base: "full", md: "320px" }}>
          <FilterBar
            size="sm"
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t("recipients.search")}
          />
        </Box>
        <Text fontSize="sm" color="text.muted">
          {t("campaigns.recipients", { count: total })}
        </Text>
        <Box ml="auto">
          <FilterMenu<EmailRecipientFilter | typeof ALL>
            label={t("recipients.statusFilter")}
            icon={FiCircleDot}
            value={filter}
            allValue={ALL}
            onChange={setFilter}
            dataCy="email-recipients-filter"
            portalled={false}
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
        </Box>
      </Flex>
      {query.isFetchNextPageError && (
        <Text role="alert">{t("common:errors.loadError")}</Text>
      )}
      <Box flex="1" minH="0" overflowY="auto">
        <DataTable
          columns={columns}
          rows={rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)}
          getRowId={getRowId}
          ariaLabel={t("recipients.title")}
          rowHeight="60px"
          minWidth="720px"
          empty={
            query.isPending ? null : query.isError ? (
              <EmptyState
                icon={FiSearch}
                title={t("common:errors.somethingWentWrong")}
                description={t("common:errors.loadError")}
                actionLabel={t("common:actions.retry")}
                actionDisabled={blocked || query.isFetching}
                onAction={() => void query.refetch()}
              />
            ) : (
              <EmptyState
                icon={FiSearch}
                title={t("recipients.none")}
                description={t("recipients.noneDescription")}
                size="sm"
              />
            )
          }
        />
      </Box>
      {rows.length > 0 ? (
        <Flex
          align="center"
          justify="space-between"
          px="6"
          py="3"
          gap="3"
          flexShrink={0}
          borderTopWidth="1px"
          borderColor="border.subtle"
          data-cy="email-recipients-pages"
        >
          <Text
            fontSize="sm"
            color="text.muted"
            fontVariantNumeric="tabular-nums"
          >
            {t("recipients.range", {
              from: view.from,
              to: view.to,
              total: view.totalLabel,
            })}
          </Text>
          <Flex align="center" gap="2">
            <IconButton
              size="xs"
              variant="ghost"
              aria-label={t("recipients.previous")}
              disabled={current === 0}
              onClick={() => previous(current)}
              data-cy="email-recipients-previous"
            >
              <FiChevronLeft />
            </IconButton>
            <Text
              fontSize="sm"
              color="text.secondary"
              fontVariantNumeric="tabular-nums"
            >
              {view.pages ? `${current + 1} / ${view.pages}` : current + 1}
            </Text>
            <IconButton
              size="xs"
              variant="ghost"
              aria-label={t("recipients.next")}
              disabled={
                !view.hasNext ||
                blocked ||
                query.isFetching ||
                query.isPlaceholderData
              }
              onClick={() => void goNext()}
              data-cy="email-recipients-next"
            >
              <FiChevronRight />
            </IconButton>
          </Flex>
        </Flex>
      ) : null}
    </Flex>
  );
}
