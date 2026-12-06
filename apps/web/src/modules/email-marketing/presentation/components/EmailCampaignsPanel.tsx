import { useMemo, useState } from "react";
import { Box, Button, Flex, Text } from "@chakra-ui/react";
import { generatePath, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { EMAIL_CAMPAIGN_STATUSES } from "@pingo/shared-types";
import { FiFlask, FiList, FiPlus, FiSend } from "@/shared/components/icons";
import {
  DataTable,
  type DataTableColumn,
} from "@/shared/components/ui/DataTable";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import {
  InlineSelect,
  type InlineSelectOption,
} from "@/shared/components/ui/InlineSelect";
import { ProgressBar } from "@/shared/components/ui/ProgressBar";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import type {
  EmailCampaign,
  EmailCampaignStatus as Status,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { EmailCampaignStatus } from "@/modules/email-marketing/presentation/components/EmailCampaignStatus";
import { EmailQuotaHeader } from "@/modules/email-marketing/presentation/components/EmailQuotaHeader";
import {
  useEmailCampaigns,
  useEmailQuota,
} from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";
import {
  groupByTest,
  sentCount,
  sentShare,
} from "@/modules/email-marketing/presentation/utils/campaignDisplay";
import { formatRate } from "@/modules/email-marketing/presentation/utils/campaignMetrics";

type Layout = "list" | "byTest";
/** % entregues (of sent), % abertos and % cliques (of delivered). */
const RATE_COLUMNS = ["delivered", "opened", "clicked"] as const;
const ALL = "all" as const;
const getRowId = (campaign: EmailCampaign) => campaign.id;

/** Campanhas: the day's quota and the account's campaigns, by status, in one
 *  list or by test. A row opens the campaign. */
export function EmailCampaignsPanel() {
  const { t } = useTranslation("emailMarketing");
  const navigate = useNavigate();
  const [status, setStatus] = useState<Status | typeof ALL>(ALL);
  const [layout, setLayout] = useState<Layout>("list");
  const { data: campaigns, isPending, isError } = useEmailCampaigns(
    status === ALL ? null : status,
  );
  const { data: quota } = useEmailQuota();

  const openNew = () => navigate(ROUTE_PATHS.emailCampaignNew);

  const columns = useMemo<DataTableColumn<EmailCampaign>[]>(
    () => [
      {
        key: "name",
        header: t("campaigns.table.name"),
        width: "minmax(200px, 2fr)",
        render: (campaign) => (
          <Flex direction="column" minW={0} lineHeight="1.35">
            <Text fontSize="sm" fontWeight="600" color="text.primary" truncate>
              {campaign.name}
            </Text>
            <Text fontSize="xs" color="text.muted" truncate>
              {campaign.abTest
                ? t("campaigns.variationOf", {
                    label: campaign.abTest.label,
                    test: campaign.abTest.name,
                  })
                : campaign.templateName}
            </Text>
          </Flex>
        ),
      },
      {
        key: "audience",
        header: t("campaigns.table.audience"),
        width: "110px",
        render: (campaign) => (
          <Text fontSize="sm" color="text.secondary">
            {t("campaigns.recipients", { count: campaign.counts.total })}
          </Text>
        ),
      },
      {
        key: "progress",
        header: t("campaigns.table.progress"),
        width: "minmax(140px, 1fr)",
        render: (campaign) => (
          <Flex direction="column" gap="1" minW={0}>
            <Text fontSize="xs" color="text.secondary">
              {t("campaigns.sentOf", {
                sent: sentCount(campaign),
                total: campaign.counts.total,
              })}
            </Text>
            <ProgressBar
              value={sentShare(campaign)}
              ariaLabel={t("campaigns.table.progress")}
            />
          </Flex>
        ),
      },
      ...RATE_COLUMNS.map(
        (rate): DataTableColumn<EmailCampaign> => ({
          key: rate,
          header: t(`campaigns.table.${rate}`),
          width: "92px",
          render: (campaign) => (
            <Text fontSize="sm" color="text.secondary" fontVariantNumeric="tabular-nums">
              {formatRate(campaign.metrics.rates[rate])}
            </Text>
          ),
        }),
      ),
      {
        key: "status",
        header: t("campaigns.table.status"),
        width: "minmax(160px, 1.2fr)",
        render: (campaign) => (
          <EmailCampaignStatus campaign={campaign} quota={quota} />
        ),
      },
    ],
    [t, quota],
  );

  const groups = useMemo(
    () =>
      layout === "byTest" && campaigns
        ? groupByTest(campaigns, t("campaigns.noTest")).map((group) => ({
            ...group,
            icon: group.key === "single" ? undefined : <FiFlask />,
          }))
        : undefined,
    [layout, campaigns, t],
  );

  const statusOptions = useMemo<InlineSelectOption<Status | typeof ALL>[]>(
    () => [
      { value: ALL, label: t("campaigns.allStatuses") },
      ...EMAIL_CAMPAIGN_STATUSES.map((value) => ({
        value,
        label: t(`campaigns.status.${value}`),
      })),
    ],
    [t],
  );

  const isEmpty = !isPending && !isError && campaigns.length === 0 && status === ALL;

  return (
    <Flex direction="column" gap="4">
      <Flex align="center" justify="space-between" gap="4" wrap="wrap">
        <EmailQuotaHeader />
        <Flex align="center" gap="2" wrap="wrap" ml="auto">
          <InlineSelect<Status | typeof ALL>
            value={status}
            onChange={setStatus}
            options={statusOptions}
            ariaLabel={t("campaigns.statusFilter")}
            dataCy="email-campaigns-status"
          />
          <SegmentedControl<Layout>
            ariaLabel={t("campaigns.layout")}
            value={layout}
            onChange={setLayout}
            options={[
              { value: "list", label: t("campaigns.layoutList"), icon: <FiList /> },
              { value: "byTest", label: t("campaigns.layoutByTest"), icon: <FiFlask /> },
            ]}
          />
          <Button size="sm" onClick={openNew} data-cy="email-campaign-new">
            <FiPlus />
            {t("campaigns.new")}
          </Button>
        </Flex>
      </Flex>

      {isEmpty || isError ? (
        <EmptyState
          icon={FiSend}
          title={isError ? t("campaigns.loadError") : t("campaigns.emptyTitle")}
          description={
            isError ? t("templates.loadErrorDescription") : t("campaigns.emptyDescription")
          }
          actionLabel={t("campaigns.new")}
          onAction={openNew}
        />
      ) : (
        <Box
          bg="bg.surface"
          borderWidth="1px"
          borderColor="border.subtle"
          borderRadius="xl"
          overflow="hidden"
        >
          <DataTable
            columns={columns}
            rows={campaigns ?? []}
            groups={groups}
            getRowId={getRowId}
            ariaLabel={t("campaigns.title")}
            onRowClick={(campaign) =>
              navigate(generatePath(ROUTE_PATHS.emailCampaign, { id: campaign.id }))
            }
            rowHeight="64px"
            minWidth="900px"
            empty={
              <Text px="5" py="6" fontSize="sm" color="text.muted">
                {isPending ? "" : t("campaigns.noneWithStatus")}
              </Text>
            }
          />
        </Box>
      )}
    </Flex>
  );
}
