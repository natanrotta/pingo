import { useRetryBlocked } from "@/shared/hooks/useRetryBlocked";
import { retryDeadline } from "@/core/errors/AppError";
import { useMemo } from "react";
import { Button, Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { TableSkeleton } from "@/shared/components/skeletons/TableSkeleton";
import {
  DataTable,
  type DataTableColumn,
} from "@/shared/components/ui/DataTable";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { FiSearch } from "@/shared/components/icons";
import { Notice } from "@/shared/components/ui/Notice";
import { Panel } from "@/shared/components/ui/Panel";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { dayOf } from "@/shared/utils/dayRange";
import type { AiAction } from "@/modules/ai-actions/domain/entities/AiAction";
import { AiActionCell } from "@/modules/ai-actions/presentation/components/AiActionCell";
import { AiActionFilterBar } from "@/modules/ai-actions/presentation/components/AiActionFilterBar";
import { AiActionWhen } from "@/modules/ai-actions/presentation/components/AiActionWhen";
import { useAiActionsList } from "@/modules/ai-actions/presentation/hooks/useAiActions";
import {
  contextOf,
  decisionOf,
  STATUS_TONES,
} from "@/modules/ai-actions/presentation/utils/aiActionDisplay";
import {
  type AiActionFilters,
  toListFilter,
} from "@/modules/ai-actions/presentation/utils/aiActionFilters";

interface HistoryActionsTabProps {
  /** What the bar shows. */
  filters: AiActionFilters;
  /** What the list asks for: the same, with the search settled. */
  applied: AiActionFilters;
  onFiltersChange: (patch: Partial<AiActionFilters>) => void;
  onFiltersClear: () => void;
  onOpen: (action: AiAction) => void;
}

/**
 * "Histórico": every action of an agent that no longer waits, the newest
 * first, with how it ended and who decided and where. It opens on today.
 */
export function HistoryActionsTab({
  filters,
  applied,
  onFiltersChange,
  onFiltersClear,
  onOpen,
}: HistoryActionsTabProps) {
  const { t } = useTranslation("aiActions");
  // "Today" moves on with the day.
  const today = dayOf(new Date());
  const listFilter = useMemo(
    () => toListFilter("history", applied, today),
    [applied, today],
  );
  const query = useAiActionsList("history", listFilter);
  const blocked = useRetryBlocked(retryDeadline(query));
  const rows = useMemo(
    () => query.data?.pages.flatMap((page) => page.items) ?? [],
    [query.data],
  );

  const columns = useMemo<DataTableColumn<AiAction>[]>(
    () => [
      {
        key: "action",
        header: t("history.columns.action"),
        width: "minmax(0, 2.6fr)",
        render: (action) => <AiActionCell action={action} avatarSize={28} />,
      },
      {
        key: "context",
        header: t("history.columns.context"),
        width: "minmax(0, 1.2fr)",
        render: (action) => {
          const context = contextOf(action);
          return (
            <Text fontSize="xs" color="text.secondary" truncate>
              {typeof context === "string" ? context : t(context.key)}
            </Text>
          );
        },
      },
      {
        key: "status",
        header: t("history.columns.status"),
        width: "124px",
        render: (action) => (
          <StatusBadge
            status={STATUS_TONES[action.status]}
            label={t(`statuses.${action.status}`)}
          />
        ),
      },
      {
        key: "decision",
        header: t("history.columns.decision"),
        width: "150px",
        render: (action) => {
          const decision = decisionOf(action);
          return (
            <Text fontSize="xs" color="text.secondary" truncate>
              {t(decision.key, decision.params)}
            </Text>
          );
        },
      },
      {
        key: "when",
        header: t("history.columns.when"),
        width: "96px",
        align: "end",
        render: (action) => (
          <AiActionWhen at={action.createdAt} color="text.muted" />
        ),
      },
    ],
    [t],
  );

  return (
    <Flex direction="column" gap="3" data-cy="history-actions-tab">
      <AiActionFilterBar
        tab="history"
        filters={filters}
        onChange={onFiltersChange}
        onClear={onFiltersClear}
      />
      <Panel>
        {query.isPending ? (
          <TableSkeleton rows={6} columns={4} />
        ) : query.isError && !query.data ? (
          <Flex p="4" direction="column" gap="2" align="start">
            <Notice tone="error" title={t("history.error.title")}>
              {t("history.error.description")}
            </Notice>
            <Button
              size="xs"
              variant="outline"
              disabled={blocked || query.isFetching}
              onClick={() => void query.refetch()}
            >
              {t("common:actions.retry")}
            </Button>
          </Flex>
        ) : (
          <DataTable
            ariaLabel={t("history.title")}
            columns={columns}
            rows={rows}
            getRowId={(action) => action.id}
            onRowClick={onOpen}
            rowHeight="58px"
            minWidth="860px"
            empty={
              <EmptyState
                icon={FiSearch}
                title={t("history.empty")}
                description={t("history.emptyDescription")}
                actionLabel={t("history.clearFilters")}
                onAction={onFiltersClear}
                size="sm"
              />
            }
            footer={
              <Flex
                align="center"
                gap="3"
                px="4"
                py="2.5"
                borderTopWidth="1px"
                borderColor="border.subtle"
                bg="bg.sunken"
                data-cy="history-footer"
              >
                <Text fontSize="xs" color="text.muted" textStyle="numeric">
                  {t("history.count", { count: rows.length })}
                </Text>
                {query.hasNextPage ? (
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={
                      blocked || query.isFetching || query.isPlaceholderData
                    }
                    onClick={() => void query.fetchNextPage()}
                    loading={query.isFetchingNextPage}
                  >
                    {query.isFetchNextPageError
                      ? t("common:actions.retry")
                      : t("list.loadMore")}
                  </Button>
                ) : null}
              </Flex>
            }
          />
        )}
      </Panel>
    </Flex>
  );
}
