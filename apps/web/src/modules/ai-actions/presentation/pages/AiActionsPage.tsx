import { useAuth } from "@/modules/auth";
import { useCallback, useEffect, useState } from "react";
import { Box } from "@chakra-ui/react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiSparkles } from "@/shared/components/icons";
import { PageHeader } from "@/shared/components/ui/PageHeader";
import { PageTabs, type PageTabItem } from "@/shared/components/ui/PageTabs";
import { useNotify } from "@/shared/hooks/useNotify";
import {
  PAGE_GUTTER_TOP,
  PAGE_GUTTER_TOP_BLEED,
  PAGE_GUTTER_X,
  PAGE_GUTTER_X_BLEED,
} from "@/shared/constants/layout";
import type { Agent } from "@/modules/ai-actions/domain/entities/Agent";
import type { AiAction } from "@/modules/ai-actions/domain/entities/AiAction";
import { AgentsTab } from "@/modules/ai-actions/presentation/components/AgentsTab";
import { AiActionModal } from "@/modules/ai-actions/presentation/components/AiActionModal";
import { HistoryActionsTab } from "@/modules/ai-actions/presentation/components/HistoryActionsTab";
import { PendingActionsTab } from "@/modules/ai-actions/presentation/components/PendingActionsTab";
import { useAiActionFilters } from "@/modules/ai-actions/presentation/hooks/useAiActionFilters";
import {
  useAiAction,
  useAiSummary,
} from "@/modules/ai-actions/presentation/hooks/useAiActions";

const TABS = ["pending", "history", "agents"] as const;
type AiActionsTab = (typeof TABS)[number];

const TAB_PARAM = "tab";
const ACTION_PARAM = "action";

const isTab = (value: string | null): value is AiActionsTab =>
  TABS.includes(value as AiActionsTab);

/**
 * Ações da IA: what waits for the user (first), what the agents did, and the
 * agents. The tab is in the URL (`?tab=`), so a link opens one; the filters
 * of the two lists stay while the tab changes. The action open in the modal
 * is in the URL too (`?action=<id>`), so a link opens it over any tab; an id
 * that cannot be read says so and leaves the URL.
 */
export function AiActionsPage() {
  const { t } = useTranslation("aiActions");
  const [params, setParams] = useSearchParams();
  const admin = useAuth().user?.active?.role === "ADMIN";
  const requested = params.get(TAB_PARAM);
  const tab: AiActionsTab =
    isTab(requested) && (requested !== "agents" || admin)
      ? requested
      : "pending";
  const { data: summary } = useAiSummary();
  const { filters, applied, change, clear, showAgent } = useAiActionFilters();
  const { showError } = useNotify();
  const actionId = params.get(ACTION_PARAM);
  // The line that was clicked: a link has none and waits for the read.
  const [line, setLine] = useState<AiAction | null>(null);
  const isFromLine = line !== null && line.id === actionId;
  const linked = useAiAction(actionId);
  const opened = !actionId ? null : isFromLine ? line : (linked.data ?? null);

  const setTab = useCallback(
    (value: AiActionsTab) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (value === "pending") next.delete(TAB_PARAM);
          else next.set(TAB_PARAM, value);
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  const viewHistoryOf = useCallback(
    (agent: Agent) => {
      showAgent(agent.id);
      setTab("history");
    },
    [showAgent, setTab],
  );
  const setAction = useCallback(
    (id: string | null) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (id === null) next.delete(ACTION_PARAM);
          else next.set(ACTION_PARAM, id);
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  const openAction = useCallback(
    (action: AiAction) => {
      setLine(action);
      setAction(action.id);
    },
    [setAction],
  );
  const closeAction = useCallback(() => {
    setLine(null);
    setAction(null);
  }, [setAction]);

  // A link to an action that is gone, or that never was one of the account's.
  const isLinkBroken = actionId !== null && !isFromLine && linked.isError;
  const linkError = linked.error;
  useEffect(() => {
    if (!isLinkBroken) return;
    showError(linkError, t("action.loadError.title"));
    setAction(null);
  }, [isLinkBroken, linkError, showError, setAction, t]);

  const pending = summary?.pending ?? 0;
  const items: PageTabItem[] = [
    {
      value: "pending",
      label: t("page.tabs.pending"),
      count: pending > 0 ? pending : undefined,
    },
    { value: "history", label: t("page.tabs.history") },
    ...(admin ? [{ value: "agents", label: t("page.tabs.agents") }] : []),
  ];

  return (
    <>
      <PageHeader
        icon={FiSparkles}
        title={t("page.title")}
        description={t("page.description")}
      />
      <Box mx={PAGE_GUTTER_X_BLEED} mt={PAGE_GUTTER_TOP_BLEED} pb="10">
        <PageTabs
          items={items}
          value={tab}
          onChange={(value) => setTab(value as AiActionsTab)}
          ariaLabel={t("page.tabs.label")}
          px={PAGE_GUTTER_X}
        >
          <Box px={PAGE_GUTTER_X} pt={PAGE_GUTTER_TOP}>
            {tab === "pending" ? (
              <PendingActionsTab
                filters={filters}
                applied={applied}
                onFiltersChange={change}
                onFiltersClear={clear}
                onOpen={openAction}
              />
            ) : tab === "history" ? (
              <HistoryActionsTab
                filters={filters}
                applied={applied}
                onFiltersChange={change}
                onFiltersClear={clear}
                onOpen={openAction}
              />
            ) : (
              <AgentsTab onViewHistory={viewHistoryOf} />
            )}
          </Box>
        </PageTabs>
      </Box>

      <AiActionModal action={opened} onClose={closeAction} />
    </>
  );
}
