import { useCallback, useMemo, useState } from "react";
import { Button, Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FiLink } from "@/shared/components/icons";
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
import type { OAuthGrant } from "@/modules/account/domain/entities/OAuth";
import {
  useOAuthGrants,
  useRevokeOAuthGrant,
} from "@/modules/account/presentation/hooks/useOAuth";

/**
 * "Aplicativos conectados": each OAuth authorization with the one agent it
 * connects as and when it was last used, and a revoke that works at once.
 */
export function OAuthGrantsPanel() {
  const { t } = useTranslation("settings");
  const { showSuccess } = useNotify();
  const grantsQuery = useOAuthGrants();
  const revokeGrant = useRevokeOAuthGrant();
  const [revoking, setRevoking] = useState<OAuthGrant | null>(null);

  const closeRevoke = useCallback(() => setRevoking(null), []);
  const confirmRevoke = useCallback(() => {
    if (!revoking) return;
    revokeGrant.mutate(revoking.id, {
      onSuccess: () => {
        setRevoking(null);
        showSuccess(t("oauthGrant.revoked"));
      },
    });
  }, [revoking, revokeGrant, showSuccess, t]);

  const columns = useMemo<DataTableColumn<OAuthGrant>[]>(
    () => [
      {
        key: "client",
        header: t("oauthGrant.columns.client"),
        width: "minmax(0, 1.5fr)",
        render: ({ client }) => (
          <Flex direction="column" gap="1" minW={0} py="3">
            <Text fontSize="sm" fontWeight="semibold" truncate>
              {client.name}
            </Text>
            <Text fontSize="xs" color="text.muted">
              {t("oauthGrant.unverified")}
            </Text>
          </Flex>
        ),
      },
      {
        key: "agent",
        header: t("oauthGrant.columns.agent"),
        render: ({ agent }) => (
          <Flex direction="column" gap="0.5" align="flex-start" minW={0}>
            <Flex align="center" gap="2" minW={0} color="text.secondary">
              <AgentAvatar color={agent.color} size={20} />
              <Text fontSize="sm" truncate>
                {agent.name}
              </Text>
            </Flex>
            {agent.deleted || !agent.active ? (
              <Text fontSize="xs" color="status.error.fg">
                {t(
                  agent.deleted
                    ? "oauthGrant.agentDeleted"
                    : "oauthGrant.agentOff",
                )}
              </Text>
            ) : null}
          </Flex>
        ),
      },
      {
        key: "usage",
        header: t("oauthGrant.columns.usage"),
        render: (grant) => (
          <Flex direction="column" gap="0.5" align="flex-start">
            <StatusBadge
              status={grant.lastUsedAt ? "success" : "neutral"}
              label={t(grant.lastUsedAt ? "apiToken.inUse" : "apiToken.unused")}
            />
            <Text fontSize="xs" color="text.muted">
              {t("apiToken.createdAt", {
                date: formatShortDate(grant.createdAt),
              })}
              {grant.lastUsedAt
                ? ` · ${t("apiToken.lastUsedAt", {
                    date: formatDateTime(grant.lastUsedAt),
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
        render: (grant) => (
          <Button
            size="xs"
            variant={"dangerOutline" as "outline"}
            aria-label={t("apiToken.revokeLabel", { name: grant.client.name })}
            onClick={() => setRevoking(grant)}
          >
            {t("apiToken.revoke")}
          </Button>
        ),
      },
    ],
    [t],
  );

  const grants = grantsQuery.data ?? [];

  return (
    <Panel
      data-cy="oauth-grants-panel"
      flexShrink={0}
      title={t("oauthGrant.title")}
      description={t("oauthGrant.description")}
      icon={<ToneTile icon={FiLink} tone="info" />}
    >
      {grantsQuery.isPending ? (
        <DelayedSkeleton>
          <TableSkeleton rows={3} columns={3} hasAvatar={false} />
        </DelayedSkeleton>
      ) : grantsQuery.isError ? (
        <Flex p="4">
          <Notice tone="error" title={t("oauthGrant.error.title")}>
            {t("oauthGrant.error.description")}
          </Notice>
        </Flex>
      ) : grants.length === 0 ? (
        <EmptyState
          size="sm"
          icon={FiLink}
          title={t("oauthGrant.empty.title")}
          description={t("oauthGrant.empty.description")}
        />
      ) : (
        <DataTable
          ariaLabel={t("oauthGrant.title")}
          columns={columns}
          rows={grants}
          getRowId={(grant) => grant.id}
          rowHeight="64px"
          minWidth="640px"
        />
      )}

      <ConfirmDialog
        isOpen={revoking !== null}
        onClose={closeRevoke}
        onConfirm={confirmRevoke}
        title={t("oauthGrant.revokeConfirm.title")}
        description={t("oauthGrant.revokeConfirm.description", {
          name: revoking?.client.name ?? "",
        })}
        confirmLabel={t("apiToken.revokeConfirm.confirm")}
        isLoading={revokeGrant.isPending}
        isDanger
      />
    </Panel>
  );
}
