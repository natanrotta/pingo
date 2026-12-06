import { useMemo } from "react";
import { Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { EMAIL_AB_MIN_DELIVERED } from "@pingo/shared-types";
import {
  DataTable,
  type DataTableColumn,
} from "@/shared/components/ui/DataTable";
import { Panel } from "@/shared/components/ui/Panel";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import type { EmailAbComparisonRow } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import {
  bestClickVariation,
  formatRate,
} from "@/modules/email-marketing/presentation/utils/campaignMetrics";

const getRowId = (row: EmailAbComparisonRow) => row.campaignId;

/** The test's variations side by side; the best click rate is highlighted
 *  only once every variation has enough delivered to tell. */
export function EmailAbComparison({
  rows,
  currentId,
}: {
  rows: EmailAbComparisonRow[];
  currentId: string;
}) {
  const { t } = useTranslation("emailMarketing");
  const best = bestClickVariation(rows);

  const columns = useMemo<DataTableColumn<EmailAbComparisonRow>[]>(
    () => [
      {
        key: "variation",
        header: t("detail.ab.variation"),
        width: "minmax(180px, 2fr)",
        render: (row) => (
          <Flex align="center" gap="2" minW={0}>
            <Text
              fontSize="sm"
              fontWeight={row.campaignId === currentId ? "600" : "500"}
              truncate
            >
              {row.label} · {row.name}
            </Text>
            {row.campaignId === best ? (
              <StatusBadge status="success" label={t("detail.ab.best")} />
            ) : null}
          </Flex>
        ),
      },
      {
        key: "sent",
        header: t("detail.metrics.sent"),
        width: "90px",
        render: (row) => <Text fontSize="sm">{row.metrics.sent}</Text>,
      },
      {
        key: "delivered",
        header: t("campaigns.table.delivered"),
        width: "100px",
        render: (row) => (
          <Text fontSize="sm">{formatRate(row.metrics.rates.delivered)}</Text>
        ),
      },
      {
        key: "opened",
        header: t("campaigns.table.opened"),
        width: "100px",
        render: (row) => (
          <Text fontSize="sm">{formatRate(row.metrics.rates.opened)}</Text>
        ),
      },
      {
        key: "clicked",
        header: t("campaigns.table.clicked"),
        width: "100px",
        render: (row) => (
          <Text fontSize="sm" fontWeight={row.campaignId === best ? "600" : "400"}>
            {formatRate(row.metrics.rates.clicked)}
          </Text>
        ),
      },
    ],
    [t, best, currentId],
  );

  return (
    <Panel title={t("detail.ab.title")} data-cy="email-ab-comparison">
      <DataTable
        columns={columns}
        rows={rows}
        getRowId={getRowId}
        ariaLabel={t("detail.ab.title")}
        minWidth="560px"
      />
      {best === null ? (
        <Text px="5" py="3" fontSize="xs" color="text.muted">
          {t("detail.ab.minNote", { count: EMAIL_AB_MIN_DELIVERED })}
        </Text>
      ) : null}
    </Panel>
  );
}
