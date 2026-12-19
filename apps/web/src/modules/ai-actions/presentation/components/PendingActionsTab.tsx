import { useAuth } from "@/modules/auth";
import { useRetryBlocked } from "@/shared/hooks/useRetryBlocked";
import { retryDeadline } from "@/core/errors/AppError";
import { useMemo, useState } from "react";
import { Button, Flex, Icon, IconButton, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  FiCheck,
  FiGrid,
  FiList,
  FiSearch,
  FiUser,
  FiX,
} from "@/shared/components/icons";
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
import { AiActionCell } from "@/modules/ai-actions/presentation/components/AiActionCell";
import { AiActionFilterBar } from "@/modules/ai-actions/presentation/components/AiActionFilterBar";
import { AiActionWhen } from "@/modules/ai-actions/presentation/components/AiActionWhen";
import { useAiActionDecisions } from "@/modules/ai-actions/presentation/hooks/useAiActionDecisions";
import { useAiActionsList } from "@/modules/ai-actions/presentation/hooks/useAiActions";
import {
  contextOf,
  isApprovalRequest,
  isOpenHandoff,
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
 * "Pendentes": what waits for the user, the newest first. An approval is
 * answered on its line (Aprovar / Recusar) and a handoff is taken (Assumir);
 * a line opens the action. Nothing here expires.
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
  const { approve, refuse, assume, busy } = useAiActionDecisions();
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
        width: "100px",
        render: (action) => <AiActionWhen at={action.createdAt} />,
      },
      {
        key: "answer",
        header: "",
        width: "172px",
        align: "end",
        render: (action) => {
          const answering = busy?.id === action.id ? busy.decision : null;
          return (
            <Flex
              gap="1.5"
              justify="flex-end"
              onClick={(event) => event.stopPropagation()}
            >
              {isOpenHandoff(action) ? (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => assume(action)}
                  loading={answering === "assume"}
                  disabled={busy !== null}
                >
                  <Icon boxSize={3.5}>
                    <FiUser />
                  </Icon>
                  {t("pending.assume")}
                </Button>
              ) : (
                <>
                  <IconButton
                    size="xs"
                    variant="outline"
                    aria-label={t("pending.refuse")}
                    title={t("pending.refuse")}
                    onClick={() => refuse(action)}
                    loading={answering === "refuse"}
                    disabled={busy !== null}
                  >
                    <Icon boxSize={3.5}>
                      <FiX />
                    </Icon>
                  </IconButton>
                  {admin && (
                    <Button
                      size="xs"
                      onClick={() => approve(action)}
                      loading={answering === "approve"}
                      disabled={busy !== null}
                    >
                      <Icon boxSize={3.5}>
                        <FiCheck />
                      </Icon>
                      {t("pending.approve")}
                    </Button>
                  )}
                </>
              )}
            </Flex>
          );
        },
      },
    ],
    [admin, t, busy, approve, refuse, assume],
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
            minWidth="860px"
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
    </Flex>
  );
}
