import { useMemo, useState } from "react";
import { Box, Button, Flex, Icon, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  FiClock,
  FiCopy,
  FiEdit2,
  FiPlus,
  FiPower,
  FiSearch,
  FiSparkles,
} from "@/shared/components/icons";
import { TableSkeleton } from "@/shared/components/skeletons/TableSkeleton";
import { ActionMenu } from "@/shared/components/ui/ActionMenu";
import { AgentAvatar } from "@/shared/components/ui/AgentAvatar";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import {
  DataTable,
  type DataTableColumn,
} from "@/shared/components/ui/DataTable";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { Notice } from "@/shared/components/ui/Notice";
import { Panel } from "@/shared/components/ui/Panel";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { useNotify } from "@/shared/hooks/useNotify";
import { agentMcpUrl } from "@/shared/utils/apiUrl";
import type { Agent } from "@/modules/ai-actions/domain/entities/Agent";
import { AgentModal } from "@/modules/ai-actions/presentation/components/AgentModal";
import {
  useAgentsList,
  useUpdateAgent,
} from "@/modules/ai-actions/presentation/hooks/useAgents";
import { policySummary } from "@/modules/ai-actions/presentation/utils/agentForm";

interface AgentsTabProps {
  /** "Ver histórico": Histórico narrowed to what this agent did. */
  onViewHistory: (agent: Agent) => void;
}

/**
 * "Agentes": who acts by the MCP, whether each one is on, how much of what
 * it does waits for a person and what it did so far. A line opens the agent.
 */
export function AgentsTab({ onViewHistory }: AgentsTabProps) {
  const { t } = useTranslation("aiActions");
  const { showSuccess, showError } = useNotify();
  const agentsQuery = useAgentsList();
  const updateAgent = useUpdateAgent();
  const [search, setSearch] = useState("");
  // `undefined`: closed. `null`: a new agent.
  const [editing, setEditing] = useState<Agent | null | undefined>(undefined);
  const [turningOff, setTurningOff] = useState<Agent | null>(null);

  const agents = useMemo(() => agentsQuery.data ?? [], [agentsQuery.data]);
  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return agents;
    return agents.filter(
      ({ name, key }) =>
        name.toLowerCase().includes(query) || key.includes(query),
    );
  }, [agents, search]);

  const columns = useMemo<DataTableColumn<Agent>[]>(
    () => [
      {
        key: "agent",
        header: t("agents.columns.agent"),
        width: "minmax(0, 2fr)",
        render: (agent) => (
          <Flex align="center" gap="3" minW={0}>
            <AgentAvatar color={agent.color} size={32} />
            <Box minW={0}>
              <Text fontSize="sm" fontWeight="semibold" truncate>
                {agent.name}
              </Text>
              <Text fontSize="xs" color="text.muted" truncate>
                {t(`agents.source.${agent.source}`)} ·{" "}
                <Text as="span" textStyle="mono" fontSize="xs">
                  {agent.key}
                </Text>
              </Text>
            </Box>
          </Flex>
        ),
      },
      {
        key: "status",
        header: t("agents.columns.status"),
        width: "120px",
        render: ({ active, queuePaused }) =>
          active && queuePaused ? (
            <StatusBadge
              status={queuePaused.reason === "manual" ? "neutral" : "error"}
              label={t("agents.queuePaused")}
            />
          ) : (
            <StatusBadge
              status={active ? "success" : "neutral"}
              label={t(active ? "agents.on" : "agents.off")}
            />
          ),
      },
      {
        key: "policy",
        header: t("agents.columns.policy"),
        width: "minmax(0, 1.2fr)",
        render: (agent) => {
          const { approval, blocked } = policySummary(agent.policy);
          const parts = [
            approval > 0
              ? t("agents.policy.approval", { count: approval })
              : t("agents.policy.allDirect"),
            ...(blocked > 0
              ? [t("agents.policy.blocked", { count: blocked })]
              : []),
          ];
          return (
            <Text fontSize="sm" color="text.secondary" truncate>
              {parts.join(" · ")}
            </Text>
          );
        },
      },
      ...(["actions", "pending", "attending"] as const).map(
        (stat): DataTableColumn<Agent> => ({
          key: stat,
          header: t(`agents.columns.${stat}`),
          width: "92px",
          align: "end",
          render: (agent) => (
            <Text
              fontSize="sm"
              textStyle="numeric"
              color={agent.stats[stat] > 0 ? "text.primary" : "text.muted"}
            >
              {agent.stats[stat]}
            </Text>
          ),
        }),
      ),
    ],
    [t],
  );

  const copyUrl = async (agent: Agent) => {
    try {
      await navigator.clipboard.writeText(agentMcpUrl(agent.key));
      showSuccess(t("agents.urlCopied"));
    } catch (error) {
      showError(error, t("agents.urlCopyFailed"));
    }
  };

  const setPower = (agent: Agent) =>
    updateAgent.mutate(
      { id: agent.id, input: { active: !agent.active } },
      {
        onSuccess: () => {
          setTurningOff(null);
          showSuccess(
            t(agent.active ? "agents.turnedOff" : "agents.turnedOn", {
              name: agent.name,
            }),
          );
        },
      },
    );

  // Turning it off cancels what it asked for: said before it happens.
  const togglePower = (agent: Agent) =>
    agent.active && agent.stats.pending > 0
      ? setTurningOff(agent)
      : setPower(agent);

  return (
    <Flex direction="column" gap="3" data-cy="agents-tab">
      <FilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("agents.search")}
        searchLabel={t("agents.search")}
        trailing={
          <Button onClick={() => setEditing(null)}>
            <Icon boxSize={3.5}>
              <FiPlus />
            </Icon>
            {t("agents.new")}
          </Button>
        }
      />
      <Panel>
        {agentsQuery.isPending ? (
          <TableSkeleton rows={3} columns={5} />
        ) : agentsQuery.isError ? (
          <Flex p="4">
            <Notice tone="error" title={t("agents.error.title")}>
              {t("agents.error.description")}
            </Notice>
          </Flex>
        ) : agents.length === 0 ? (
          <EmptyState
            icon={FiSparkles}
            title={t("agents.empty.title")}
            description={t("agents.empty.description")}
            actionLabel={t("agents.new")}
            onAction={() => setEditing(null)}
          />
        ) : (
          <DataTable
            ariaLabel={t("agents.title")}
            columns={columns}
            rows={rows}
            getRowId={(agent) => agent.id}
            onRowClick={setEditing}
            rowHeight="60px"
            minWidth="900px"
            empty={
              <EmptyState
                icon={FiSearch}
                title={t("agents.noMatch")}
                description={t("agents.noMatchDescription")}
                size="sm"
              />
            }
            renderRowActions={(agent) => (
              <ActionMenu
                triggerLabel={t("agents.actionsOf", { name: agent.name })}
                items={[
                  {
                    label: t("agents.edit"),
                    icon: FiEdit2,
                    onClick: () => setEditing(agent),
                  },
                  {
                    label: t("agents.viewHistory"),
                    icon: FiClock,
                    onClick: () => onViewHistory(agent),
                  },
                  {
                    label: t("agents.copyUrl"),
                    icon: FiCopy,
                    onClick: () => void copyUrl(agent),
                  },
                  {
                    label: t(agent.active ? "agents.turnOff" : "agents.turnOn"),
                    icon: FiPower,
                    onClick: () => togglePower(agent),
                    isDanger: agent.active,
                  },
                ]}
              />
            )}
            footer={
              <Text fontSize="xs" color="text.muted" px="4" py="3">
                {t("agents.autoCreated")}
              </Text>
            }
          />
        )}
      </Panel>

      <AgentModal
        isOpen={editing !== undefined}
        onClose={() => setEditing(undefined)}
        agent={editing ?? null}
      />
      <ConfirmDialog
        isOpen={turningOff !== null}
        onClose={() => setTurningOff(null)}
        onConfirm={() => turningOff && setPower(turningOff)}
        isLoading={updateAgent.isPending}
        title={t("agents.turnOffConfirm.title", {
          name: turningOff?.name ?? "",
        })}
        description={t("agents.turnOffConfirm.description")}
        confirmLabel={t("agents.turnOff")}
      />
    </Flex>
  );
}
