import { useCallback, useMemo, useState } from "react";
import { Button, Flex, Icon, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FiKey, FiPlus } from "@/shared/components/icons";
import { DelayedSkeleton } from "@/shared/components/skeletons/DelayedSkeleton";
import { TableSkeleton } from "@/shared/components/skeletons/TableSkeleton";
import { AgentAvatar } from "@/shared/components/ui/AgentAvatar";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import {
  DataTable,
  type DataTableColumn,
} from "@/shared/components/ui/DataTable";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { Notice } from "@/shared/components/ui/Notice";
import { Panel } from "@/shared/components/ui/Panel";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { ToneTile } from "@/shared/components/ui/ToneTile";
import { useNotify } from "@/shared/hooks/useNotify";
import { formatDateTime, formatShortDate } from "@/shared/utils/date";
import type { ApiToken } from "@/modules/account/domain/entities/ApiToken";
import {
  useApiTokens,
  useRevokeApiToken,
} from "@/modules/account/presentation/hooks/useApiTokens";

interface AgentRef {
  id: string;
  name: string;
  color: number;
}

interface ApiTokensPanelProps {
  agents: AgentRef[];
  onCreate: () => void;
  /** After a token is revoked, so nothing keeps showing its value. */
  onRevoked: (id: string) => void;
}

/**
 * "Tokens de acesso": each token with the agents it connects as and whether
 * it is used, and a revoke that asks first and works at once.
 */
export function ApiTokensPanel({
  agents,
  onCreate,
  onRevoked,
}: ApiTokensPanelProps) {
  const { t } = useTranslation("settings");
  const { showSuccess } = useNotify();
  const tokensQuery = useApiTokens();
  const revokeToken = useRevokeApiToken();
  const [revoking, setRevoking] = useState<ApiToken | null>(null);

  const closeRevoke = useCallback(() => setRevoking(null), []);
  const confirmRevoke = useCallback(() => {
    if (!revoking) return;
    const { id } = revoking;
    revokeToken.mutate(id, {
      onSuccess: () => {
        setRevoking(null);
        onRevoked(id);
        showSuccess(t("apiToken.revoked"));
      },
    });
  }, [revoking, revokeToken, onRevoked, showSuccess, t]);

  const columns = useMemo<DataTableColumn<ApiToken>[]>(() => {
    const agentsOf = (token: ApiToken): AgentRef[] =>
      agents.filter(({ id }) => token.agentIds.includes(id));
    return [
      {
        key: "name",
        header: t("apiToken.columns.name"),
        width: "minmax(0, 1.5fr)",
        render: (token) => (
          <Flex direction="column" gap="1" minW={0} py="3">
            <Text fontSize="sm" fontWeight="semibold" truncate>
              {token.name}
            </Text>
            <Text textStyle="mono" fontSize="xs" color="text.secondary">
              {token.prefix}
            </Text>
          </Flex>
        ),
      },
      {
        key: "agents",
        header: t("apiToken.columns.agents"),
        render: (token) => {
          if (token.agentAccess === "all") {
            return (
              <Text fontSize="sm" color="text.secondary">
                {t("apiToken.allAgents")}
              </Text>
            );
          }
          const chosen = agentsOf(token);
          if (chosen.length === 0) {
            return (
              <Text fontSize="sm" color="text.muted">
                {t("apiToken.noAgents")}
              </Text>
            );
          }
          return (
            <Flex align="center" gap="2" minW={0} color="text.secondary">
              <Flex flexShrink={0}>
                {chosen.slice(0, 3).map((agent, index) => (
                  <Flex key={agent.id} ms={index === 0 ? 0 : "-1.5"}>
                    <AgentAvatar color={agent.color} size={20} />
                  </Flex>
                ))}
              </Flex>
              <Text fontSize="sm" truncate>
                {chosen.length === 1
                  ? chosen[0]?.name
                  : t("apiToken.agentsCount", { count: chosen.length })}
              </Text>
            </Flex>
          );
        },
      },
      {
        key: "usage",
        header: t("apiToken.columns.usage"),
        render: (token) => (
          <Flex direction="column" gap="0.5" align="flex-start">
            <StatusBadge
              status={token.lastUsedAt ? "success" : "neutral"}
              label={t(token.lastUsedAt ? "apiToken.inUse" : "apiToken.unused")}
            />
            <Text fontSize="xs" color="text.muted">
              {t("apiToken.createdAt", {
                date: formatShortDate(token.createdAt),
              })}
              {token.lastUsedAt
                ? ` · ${t("apiToken.lastUsedAt", {
                    date: formatDateTime(token.lastUsedAt),
                  })}`
                : ""}
            </Text>
          </Flex>
        ),
      },
      {
        key: "actions",
        header: (
          <Text as="span" srOnly>
            {t("apiToken.columns.actions")}
          </Text>
        ),
        // Fixed: the header cell is empty, so `auto` would size it apart from the rows.
        width: "96px",
        align: "end",
        render: (token) => (
          <Button
            size="xs"
            variant={"dangerOutline" as "outline"}
            aria-label={t("apiToken.revokeLabel", { name: token.name })}
            onClick={() => setRevoking(token)}
          >
            {t("apiToken.revoke")}
          </Button>
        ),
      },
    ];
  }, [agents, t]);

  const tokens = tokensQuery.data ?? [];

  return (
    <Panel
      data-cy="api-tokens-panel"
      flexShrink={0}
      title={t("apiToken.title")}
      description={t("apiToken.description")}
      icon={<ToneTile icon={FiKey} tone="info" />}
      actions={
        tokens.length > 0 ? (
          <Button size="xs" variant="outline" onClick={onCreate}>
            <Icon>
              <FiPlus />
            </Icon>
            {t("apiToken.new")}
          </Button>
        ) : null
      }
    >
      {tokensQuery.isPending ? (
        <DelayedSkeleton>
          <TableSkeleton rows={4} columns={3} hasAvatar={false} />
        </DelayedSkeleton>
      ) : tokensQuery.isError ? (
        <Flex p="4">
          <Notice tone="error" title={t("apiToken.error.title")}>
            {t("apiToken.error.description")}
          </Notice>
        </Flex>
      ) : tokens.length === 0 ? (
        <EmptyState
          size="sm"
          icon={FiKey}
          title={t("apiToken.empty.title")}
          description={t("apiToken.empty.description")}
          actionLabel={t("apiToken.empty.action")}
          onAction={onCreate}
        />
      ) : (
        <DataTable
          ariaLabel={t("apiToken.title")}
          columns={columns}
          rows={tokens}
          getRowId={(token) => token.id}
          rowHeight="64px"
          minWidth="640px"
        />
      )}

      <ConfirmDialog
        isOpen={revoking !== null}
        onClose={closeRevoke}
        onConfirm={confirmRevoke}
        title={t("apiToken.revokeConfirm.title")}
        description={t("apiToken.revokeConfirm.description", {
          name: revoking?.name ?? "",
        })}
        confirmLabel={t("apiToken.revokeConfirm.confirm")}
        isLoading={revokeToken.isPending}
        isDanger
      />
    </Panel>
  );
}
