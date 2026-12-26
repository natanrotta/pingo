import { useMemo, type ReactNode } from "react";
import { Box, Button, Flex } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { AI_ACTION_TARGET_TYPES } from "@pingo/shared-types";
import { STATUS_TONES } from "../utils/aiActionDisplay";
import { FiBot, FiCalendar, FiCircleDot, FiShapes } from "@/shared/components/icons";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import {
  FilterMenu,
  type FilterMenuOption,
} from "@/shared/components/ui/FilterMenu";
import type {
  AiActionListTab,
  AiActionStatus,
  AiActionTargetType,
} from "@/modules/ai-actions/domain/entities/AiAction";
import { useAgentsList } from "@/modules/ai-actions/presentation/hooks/useAgents";
import {
  type AiActionFilters,
  hasActiveFilters,
  HISTORY_PERIODS,
  HISTORY_STATUSES,
  type HistoryPeriod,
} from "@/modules/ai-actions/presentation/utils/aiActionFilters";

const ALL = "all";

interface AiActionFilterBarProps {
  tab: AiActionListTab;
  filters: AiActionFilters;
  onChange: (patch: Partial<AiActionFilters>) => void;
  onClear: () => void;
  /** At the end of the bar: how Pendentes is laid out. */
  trailing?: ReactNode;
}

/**
 * The bar above Pendentes and Histórico: the search, the agent and what the
 * action is about; Histórico also has the status and the period.
 */
export function AiActionFilterBar({
  tab,
  filters,
  onChange,
  onClear,
  trailing,
}: AiActionFilterBarProps) {
  const { t } = useTranslation("aiActions");
  const { data: agents } = useAgentsList();

  const agentOptions = useMemo<FilterMenuOption<string>[]>(
    () => [
      { value: ALL, label: t("filters.allAgents") },
      ...(agents ?? []).map(({ id, name }) => ({ value: id, label: name })),
    ],
    [agents, t],
  );
  const typeOptions = useMemo<FilterMenuOption<AiActionTargetType | typeof ALL>[]>(
    () => [
      { value: ALL, label: t("filters.allTypes") },
      ...AI_ACTION_TARGET_TYPES.map((type) => ({
        value: type,
        label: t(`targets.${type}`),
      })),
    ],
    [t],
  );
  const statusOptions = useMemo<FilterMenuOption<AiActionStatus | typeof ALL>[]>(
    () => [
      { value: ALL, label: t("filters.allStatuses") },
      ...HISTORY_STATUSES.map((status) => ({
        value: status,
        label: t(`statuses.${status}`),
        tone: STATUS_TONES[status],
      })),
    ],
    [t],
  );
  const periodOptions = useMemo<FilterMenuOption<HistoryPeriod>[]>(
    () =>
      HISTORY_PERIODS.map((period) => ({
        value: period,
        label: t(`filters.periods.${period}`),
      })),
    [t],
  );

  return (
    <Flex align="center" gap="2" wrap="wrap" data-cy="ai-actions-filters">
      <Box w={{ base: "full", md: "260px" }}>
        <FilterBar
          size="sm"
          searchValue={filters.search}
          onSearchChange={(search) => onChange({ search })}
          searchPlaceholder={t("filters.search")}
        />
      </Box>
      <FilterMenu<string>
        label={t("filters.agent")}
        icon={FiBot}
        value={filters.agentId ?? ALL}
        allValue={ALL}
        options={agentOptions}
        onChange={(value) => onChange({ agentId: value === ALL ? null : value })}
        dataCy="ai-actions-filter-agent"
      />
      <FilterMenu<AiActionTargetType | typeof ALL>
        label={t("filters.type")}
        icon={FiShapes}
        value={filters.targetType ?? ALL}
        allValue={ALL}
        options={typeOptions}
        onChange={(value) =>
          onChange({ targetType: value === ALL ? null : value })
        }
        dataCy="ai-actions-filter-type"
      />
      {tab === "history" ? (
        <>
          <FilterMenu<AiActionStatus | typeof ALL>
            label={t("filters.status")}
            icon={FiCircleDot}
            value={filters.status ?? ALL}
            allValue={ALL}
            options={statusOptions}
            onChange={(value) =>
              onChange({ status: value === ALL ? null : value })
            }
            dataCy="ai-actions-filter-status"
          />
          <FilterMenu<HistoryPeriod>
            label={t("filters.period")}
            icon={FiCalendar}
            value={filters.period}
            allValue={ALL}
            options={periodOptions}
            onChange={(period) => onChange({ period })}
            dataCy="ai-actions-filter-period"
          />
        </>
      ) : null}
      <Box flex="1" />
      {hasActiveFilters(tab, filters) ? (
        <Button
          variant="ghost"
          onClick={onClear}
          data-cy="ai-actions-filters-clear"
        >
          {t("filters.clear")}
        </Button>
      ) : null}
      {trailing}
    </Flex>
  );
}
