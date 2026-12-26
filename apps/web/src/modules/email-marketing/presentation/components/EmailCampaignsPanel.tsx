import { useRetryBlocked } from "@/shared/hooks/useRetryBlocked";
import { retryDeadline } from "@/core/errors/AppError";
import { memo, useMemo, useState } from "react";
import { Box, Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { EMAIL_CAMPAIGN_STATUSES } from "@pingo/shared-types";
import {
  FiCircleDot,
  FiLayoutTemplate,
  FiSearch,
  FiSend,
} from "@/shared/components/icons";
import { TableSkeleton } from "@/shared/components/skeletons/TableSkeleton";
import { CountBadge } from "@/shared/components/ui/CountBadge";
import {
  DataTable,
  type DataTableColumn,
} from "@/shared/components/ui/DataTable";
import { DayRangeFilterMenu } from "@/shared/components/ui/DayRangeFilterMenu";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { FilterMenu } from "@/shared/components/ui/FilterMenu";
import { Panel } from "@/shared/components/ui/Panel";
import { RingProgress } from "@/shared/components/ui/RingProgress";
import { dayRangeOf } from "@/shared/utils/dayRange";
import type {
  EmailCampaign,
  EmailCampaignStatus as Status,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { EmailCampaignStatus } from "@/modules/email-marketing/presentation/components/EmailCampaignStatus";
import {
  useEmailCampaigns,
  useEmailQuota,
} from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";
import { useEmailTemplates } from "@/modules/email-marketing/presentation/hooks/useEmailTemplates";
import {
  CAMPAIGN_RING_TONES,
  CAMPAIGN_TONES,
  filterCampaigns,
  sentAtOf,
  sentCount,
  sentShare,
  shortDay,
  shortDayTime,
} from "@/modules/email-marketing/presentation/utils/campaignDisplay";
import { formatRate } from "@/modules/email-marketing/presentation/utils/campaignMetrics";

const ALL = "all";
const getRowId = (campaign: EmailCampaign) => campaign.id;

interface EmailCampaignsPanelProps {
  onOpen: (campaign: EmailCampaign) => void;
  onNew?: () => void;
}

/** Todas as campanhas: one table, narrowed by name, status, template and the
 *  day it went out. A row opens the campaign. */
export function EmailCampaignsPanel({
  onOpen,
  onNew,
}: EmailCampaignsPanelProps) {
  const { t } = useTranslation("emailMarketing");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status | typeof ALL>(ALL);
  const [templateId, setTemplateId] = useState<string>(ALL);
  const [days, setDays] = useState<{ from: string | null; to: string | null }>({
    from: null,
    to: null,
  });
  const listQuery = useEmailCampaigns();
  const retryBlocked = useRetryBlocked(retryDeadline(listQuery));
  const { data: campaigns, isPending, isError, refetch } = listQuery;
  const { data: templates = [] } = useEmailTemplates();
  const { data: quota } = useEmailQuota();

  const shown = useMemo(() => {
    const range = dayRangeOf(days.from, days.to);
    return filterCampaigns(campaigns ?? [], {
      search,
      status: status === ALL ? null : status,
      templateId: templateId === ALL ? null : templateId,
      sentFrom: range.from,
      sentTo: range.to,
    });
  }, [campaigns, search, status, templateId, days]);

  const columns = useMemo<DataTableColumn<EmailCampaign>[]>(
    () => [
      {
        key: "name",
        header: t("campaigns.table.name"),
        width: "minmax(220px, 2.4fr)",
        render: (campaign) => (
          <Flex direction="column" minW={0} lineHeight="1.35">
            <Text fontSize="sm" fontWeight="500" color="text.primary" truncate>
              {campaign.name}
            </Text>
            <Text fontSize="xs" color="text.muted" truncate>
              {t("campaigns.createdOn", {
                template: campaign.templateName,
                date: shortDay(campaign.createdAt),
              })}
            </Text>
          </Flex>
        ),
      },
      {
        key: "status",
        header: t("campaigns.table.status"),
        width: "minmax(130px, 1fr)",
        render: (campaign) => (
          <EmailCampaignStatus campaign={campaign} quota={quota} />
        ),
      },
      {
        key: "progress",
        header: t("campaigns.table.progress"),
        width: "minmax(160px, 1.3fr)",
        render: (campaign) => <SendProgress campaign={campaign} />,
      },
      ...(["delivered", "opened", "clicked"] as const).map(
        (rate): DataTableColumn<EmailCampaign> => ({
          key: rate,
          header: t(`campaigns.table.${rate}`),
          width: "88px",
          align: "end",
          render: (campaign) => (
            <Text
              fontSize="sm"
              fontWeight={rate === "clicked" ? "600" : "400"}
              color={rate === "clicked" ? "text.primary" : "text.secondary"}
              fontVariantNumeric="tabular-nums"
            >
              {formatRate(campaign.metrics.rates[rate])}
            </Text>
          ),
        }),
      ),
      {
        key: "sentAt",
        header: t("campaigns.table.sentAt"),
        width: "120px",
        align: "end",
        render: (campaign) => {
          const at = sentAtOf(campaign);
          return (
            <Text
              fontSize="sm"
              color="text.secondary"
              fontVariantNumeric="tabular-nums"
            >
              {at ? shortDayTime(at) : "—"}
            </Text>
          );
        },
      },
    ],
    [t, quota],
  );

  const statusOptions = useMemo(
    () => [
      { value: ALL as Status | typeof ALL, label: t("campaigns.allStatuses") },
      ...EMAIL_CAMPAIGN_STATUSES.map((value) => ({
        value: value as Status | typeof ALL,
        label: t(`campaigns.status.${value}`),
        tone: CAMPAIGN_TONES[value],
      })),
    ],
    [t],
  );
  const templateOptions = useMemo(
    () => [
      { value: ALL, label: t("campaigns.allTemplates") },
      ...templates.map((template) => ({
        value: template.id,
        label: template.name,
      })),
    ],
    [t, templates],
  );

  if (isError && !campaigns) {
    return (
      <EmptyState
        icon={FiSend}
        title={t("campaigns.loadError")}
        description={t("templates.loadErrorDescription")}
        actionLabel={t("campaigns.retry")}
        actionDisabled={retryBlocked || listQuery.isFetching}
        onAction={() => void refetch()}
      />
    );
  }
  if (!isPending && campaigns.length === 0) {
    return (
      <EmptyState
        icon={FiSend}
        title={t("campaigns.emptyTitle")}
        description={t("campaigns.emptyDescription")}
        actionLabel={t("campaigns.new")}
        onAction={onNew}
      />
    );
  }

  return (
    <Panel
      title={
        <Flex align="center" gap="2">
          {t("campaigns.all")}
          <CountBadge count={campaigns?.length ?? 0} variant="subtle" />
        </Flex>
      }
      actions={
        <Flex align="center" gap="2" wrap="wrap" justify="flex-end">
          <Box w={{ base: "full", md: "260px" }}>
            <FilterBar
              size="sm"
              searchValue={search}
              onSearchChange={setSearch}
              searchPlaceholder={t("campaigns.search")}
            />
          </Box>
          <FilterMenu<Status | typeof ALL>
            label={t("campaigns.table.status")}
            icon={FiCircleDot}
            value={status}
            allValue={ALL}
            options={statusOptions}
            onChange={setStatus}
            dataCy="email-campaigns-status"
          />
          <FilterMenu<string>
            label={t("campaigns.template")}
            icon={FiLayoutTemplate}
            value={templateId}
            allValue={ALL}
            options={templateOptions}
            onChange={setTemplateId}
            dataCy="email-campaigns-template"
          />
          <DayRangeFilterMenu
            label={t("campaigns.table.sentAt")}
            from={days.from}
            to={days.to}
            onChange={(from, to) =>
              setDays({ from: from || null, to: to || null })
            }
            onClear={() => setDays({ from: null, to: null })}
            dataCy="email-campaigns-sent"
          />
        </Flex>
      }
      // Fills what the header leaves of the page; the table scrolls inside.
      flexGrow={1}
      flexBasis="0px"
      minH="360px"
    >
      {isPending ? (
        <TableSkeleton rows={5} columns={6} hasAvatar={false} />
      ) : (
        <DataTable
          columns={columns}
          rows={shown}
          getRowId={getRowId}
          ariaLabel={t("campaigns.title")}
          onRowClick={onOpen}
          rowHeight="72px"
          minWidth="980px"
          empty={
            <EmptyState
              icon={FiSearch}
              title={t("campaigns.noResults")}
              description={t("campaigns.noResultsDescription")}
              size="sm"
            />
          }
        />
      )}
    </Panel>
  );
}

/** The ring of what was sent, "160 de 240" and "67% enviado"; a draft has
 *  not started. */
const SendProgress = memo(function SendProgress({
  campaign,
}: {
  campaign: EmailCampaign;
}) {
  const { t } = useTranslation("emailMarketing");
  const total = campaign.counts.total;
  const isDraft =
    campaign.status === "DRAFT" || campaign.status === "SCHEDULED";
  return (
    <Flex align="center" gap="2.5" minW={0}>
      <RingProgress
        value={sentShare(campaign)}
        tone={CAMPAIGN_RING_TONES[campaign.status]}
        ariaLabel={t("campaigns.table.progress")}
      />
      <Flex direction="column" minW={0} lineHeight="1.3">
        <Text
          fontSize="sm"
          color="text.primary"
          truncate
          fontVariantNumeric="tabular-nums"
        >
          {isDraft
            ? t("campaigns.notStarted")
            : t("campaigns.sentOf", { sent: sentCount(campaign), total })}
        </Text>
        <Text fontSize="xs" color="text.muted" truncate>
          {isDraft
            ? t("campaigns.ofContacts", { count: total })
            : t("campaigns.sentShare", {
                rate: formatRate(sentShare(campaign)),
              })}
        </Text>
      </Flex>
    </Flex>
  );
});
