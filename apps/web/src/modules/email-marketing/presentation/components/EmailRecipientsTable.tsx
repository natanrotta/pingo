import { useRetryBlocked } from "@/shared/hooks/useRetryBlocked";
import { retryDeadline } from "@/core/errors/AppError";
import { useRecipientPage } from "../hooks/useRecipientPage";
import { useMemo, useState } from "react";
import { Box, Flex, IconButton, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  EMAIL_CAMPAIGN_LIMITS,
  EMAIL_RECIPIENT_EVENT_TYPES,
  EMAIL_RECIPIENT_STATUSES,
} from "@pingo/shared-types";
import {
  FiChevronLeft,
  FiChevronRight,
  FiCircleDot,
  FiSearch,
} from "@/shared/components/icons";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { DataTable } from "@/shared/components/ui/DataTable";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { FilterMenu } from "@/shared/components/ui/FilterMenu";
import type {
  EmailCampaign,
  EmailRecipient,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";
import {
  isRecipientEvent,
  useEmailRecipients,
  type EmailRecipientFilter,
} from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";
import { RECIPIENT_TONES } from "../utils/campaignDisplay";
import { useRecipientColumns } from "@/modules/email-marketing/presentation/hooks/useRecipientColumns";
import { pageOf } from "@/modules/email-marketing/presentation/utils/recipientsPage";
import { useDebounce } from "@/shared/hooks/useDebounce";

const ALL = "all";
const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;
/** The statuses of an e-mail that did not leave; the rest are events. */
const UNSENT = EMAIL_RECIPIENT_STATUSES.filter(
  (status) => !isRecipientEvent(status),
);
const getRowId = (recipient: EmailRecipient) => recipient.id;

/** Contatos of a campaign: searched by name or e-mail (on the API), by
 *  what happened to the e-mail or by status, a page of ten at a time. */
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

  const columns = useRecipientColumns(
    filter !== ALL && isRecipientEvent(filter) ? filter : null,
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
              ...EMAIL_RECIPIENT_EVENT_TYPES.map((value) => ({
                value,
                tone: RECIPIENT_TONES[value],
                label: t(`recipients.events.${value}`),
              })),
              ...UNSENT.map((value) => ({
                value,
                tone: RECIPIENT_TONES[value],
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
