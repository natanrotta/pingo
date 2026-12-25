import { useAuth } from "@/modules/auth";
import { useRetryBlocked } from "@/shared/hooks/useRetryBlocked";
import { retryDeadline } from "@/core/errors/AppError";
import { useCallback, useMemo, useState } from "react";
import { isAiActionRunning } from "@pingo/shared-types";
import { Button, Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FiCheck, FiGrid, FiList, FiSearch } from "@/shared/components/icons";
import { TableSkeleton } from "@/shared/components/skeletons/TableSkeleton";
import {
  DataTable,
  type DataTableColumn,
  type DataTableGroup,
} from "@/shared/components/ui/DataTable";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { Notice } from "@/shared/components/ui/Notice";
import { Panel } from "@/shared/components/ui/Panel";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { dayOf } from "@/shared/utils/dayRange";
import type { AiAction } from "@/modules/ai-actions/domain/entities/AiAction";
import { AdjustActionModal } from "@/modules/ai-actions/presentation/components/AdjustActionModal";
import { AiActionCell } from "@/modules/ai-actions/presentation/components/AiActionCell";
import { AiActionDeadline } from "@/modules/ai-actions/presentation/components/AiActionDeadline";
import { AiActionFilterBar } from "@/modules/ai-actions/presentation/components/AiActionFilterBar";
import { AiActionWhen } from "@/modules/ai-actions/presentation/components/AiActionWhen";
import { PendingActionAnswers } from "@/modules/ai-actions/presentation/components/PendingActionAnswers";
import { useAiActionDecisions } from "@/modules/ai-actions/presentation/hooks/useAiActionDecisions";
import { useAiActionsList } from "@/modules/ai-actions/presentation/hooks/useAiActions";
import {
  contextOf,
  isApprovalRequest,
  isOpenHandoff,
  isUnconfirmed,
} from "@/modules/ai-actions/presentation/utils/aiActionDisplay";
import {
  type AiActionFilters,
  hasActiveFilters,
  toListFilter,
} from "@/modules/ai-actions/presentation/utils/aiActionFilters";

type Layout = "list" | "byType";

interface PendingActionsTabProps {
  /** What the bar shows. */
  filters: AiActionFilters;
  /** What the list asks for: the same, with the search settled. */
  applied: AiActionFilters;
  onFiltersChange: (patch: Partial<AiActionFilters>) => void;
  onFiltersClear: () => void;
  onOpen: (action: AiAction) => void;
}

/**
 * "Pendentes": what waits for the user, the newest first, and what they
 * approved while it runs. An approval and a handoff are answered on the line,
 * and an approval shows until when; a line opens the action.
 */
export function PendingActionsTab({
  filters,
  applied,
  onFiltersChange,
  onFiltersClear,
  onOpen,
}: PendingActionsTabProps) {
  const { t } = useTranslation("aiActions");
  const [layout, setLayout] = useState<Layout>("list");
  const today = dayOf(new Date());
  const listFilter = useMemo(
    () => toListFilter("pending", applied, today),
    [applied, today],
  );
  const query = useAiActionsList("pending", listFilter);
  const admin = useAuth().user?.active?.role === "ADMIN";
  const blocked = useRetryBlocked(retryDeadline(query));
  const [adjusting, setAdjusting] = useState<AiAction | null>(null);
  const closeAdjust = useCallback(() => setAdjusting(null), []);
  const decisions = useAiActionDecisions(closeAdjust);
  const rows = useMemo(
    () => query.data?.pages.flatMap((page) => page.items) ?? [],
    [query.data],
  );
  const isFiltered = hasActiveFilters("pending", applied);

  const groups = useMemo<DataTableGroup<AiAction>[] | undefined>(() => {
    if (layout !== "byType") return undefined;
    return [
      {
        key: "approvals",
        label: t("pending.groups.approvals"),
        rows: rows.filter(isApprovalRequest),
      },
      {
        key: "handoffs",
        label: t("pending.groups.handoffs"),
        rows: rows.filter(isOpenHandoff),
      },
      {
        key: "unconfirmed",
        label: t("pending.groups.unconfirmed"),
        rows: rows.filter(isUnconfirmed),
      },
      {
        key: "running",
        label: t("pending.groups.running"),
        rows: rows.filter(({ status }) => isAiActionRunning(status)),
      },
    ].filter((group) => group.rows.length > 0);
  }, [layout, rows, t]);

  const columns = useMemo<DataTableColumn<AiAction>[]>(
    () => [
      {
        key: "request",
        header: t("pending.columns.request"),
        width: "minmax(0, 2.4fr)",
        render: (action) => <AiActionCell action={action} avatarSize={30} />,
      },
      {
        key: "type",
        header: t("pending.columns.type"),
        width: "110px",
        render: (action) =>
          isOpenHandoff(action) ? (
            <StatusBadge status="info" label={t("types.handoff")} hideDot />
          ) : (
            <StatusBadge status="warning" label={t("types.approval")} hideDot />
          ),
      },
      {
        key: "context",
        header: t("pending.columns.context"),
        width: "minmax(0, 1.4fr)",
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
        key: "when",
        header: t("pending.columns.when"),
        width: "120px",
        render: (action) => (
          <Flex direction="column" lineHeight="1.4">
            <AiActionWhen at={action.createdAt} />
            {action.expiresAt ? (
              <AiActionDeadline at={action.expiresAt} />
            ) : null}
          </Flex>
        ),
      },
      {
        key: "answer",
        header: "",
        width: "190px",
        align: "end",
        render: (action) => (
          <PendingActionAnswers
            action={action}
            canApprove={admin}
            decisions={decisions}
            onAdjust={setAdjusting}
            onOpen={onOpen}
          />
        ),
      },
    ],
    [admin, t, decisions, onOpen],
  );

  return (
    <Flex direction="column" gap="3" data-cy="pending-actions-tab">
      <AiActionFilterBar
        tab="pending"
        filters={filters}
        onChange={onFiltersChange}
        onClear={onFiltersClear}
        trailing={
          <SegmentedControl<Layout>
            ariaLabel={t("pending.layout.label")}
            value={layout}
            onChange={setLayout}
            options={[
              {
                value: "list",
                label: t("pending.layout.list"),
                icon: <FiList />,
              },
              {
                value: "byType",
                label: t("pending.layout.byType"),
                icon: <FiGrid />,
              },
            ]}
          />
        }
      />
      <Panel>
        {query.isPending ? (
          <TableSkeleton rows={4} columns={4} />
        ) : query.isError && !query.data ? (
          <Flex p="4" direction="column" gap="2" align="start">
            <Notice tone="error" title={t("pending.error.title")}>
              {t("pending.error.description")}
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
        ) : rows.length === 0 ? (
          isFiltered ? (
            <EmptyState
              icon={FiSearch}
              size="sm"
              title={t("pending.noMatch.title")}
              description={t("pending.noMatch.description")}
              actionLabel={t("filters.clear")}
              onAction={onFiltersClear}
            />
          ) : (
            <EmptyState
              icon={FiCheck}
              title={t("pending.empty.title")}
              description={t("pending.empty.description")}
            />
          )
        ) : (
          <DataTable
            ariaLabel={t("pending.title")}
            columns={columns}
            rows={rows}
            groups={groups}
            getRowId={(action) => action.id}
            onRowClick={onOpen}
            rowHeight="60px"
            minWidth="900px"
            footer={
              query.hasNextPage ? (
                <Flex justify="center" px="4" py="3">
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
                </Flex>
              ) : undefined
            }
          />
        )}
      </Panel>
      {adjusting ? (
        <AdjustActionModal
          action={adjusting}
          isSending={decisions.busy?.decision === "adjust"}
          onClose={closeAdjust}
          onSubmit={(reason) => decisions.adjust(adjusting, reason)}
        />
      ) : null}
    </Flex>
  );
}
