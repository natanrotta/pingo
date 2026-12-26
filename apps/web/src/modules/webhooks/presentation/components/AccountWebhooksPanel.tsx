import { useCallback, useState } from "react";
import { Box, Button, Flex, Icon, Skeleton, Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { MAX_ACCOUNT_WEBHOOKS } from "@pingo/shared-types";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { FiBookOpen, FiPlus, FiWebhook } from "@/shared/components/icons";
import { DelayedSkeleton } from "@/shared/components/skeletons/DelayedSkeleton";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { Notice } from "@/shared/components/ui/Notice";
import { Panel } from "@/shared/components/ui/Panel";
import { ToneTile } from "@/shared/components/ui/ToneTile";
import { useNotify } from "@/shared/hooks/useNotify";
import {
  useAccountWebhooks,
  useDeleteAccountWebhook,
} from "@/modules/webhooks/application/query/useAccountWebhooks";
import type { AccountWebhook } from "@/modules/webhooks/domain/entities/AccountWebhook";
import { AccountWebhookModal } from "@/modules/webhooks/presentation/components/AccountWebhookModal";
import { AccountWebhookRow } from "@/modules/webhooks/presentation/components/AccountWebhookRow";
import { FailedDeliveriesModal } from "@/modules/webhooks/presentation/components/FailedDeliveriesModal";

/** Configurações › Webhooks: the URLs that hear what happens in the account. */
export function AccountWebhooksPanel() {
  const { t } = useTranslation("webhooks");
  const { showSuccess } = useNotify();
  const query = useAccountWebhooks();
  const deleteWebhook = useDeleteAccountWebhook();
  // The form: `null` closed, `"new"`, or the webhook it edits.
  const [editing, setEditing] = useState<AccountWebhook | "new" | null>(null);
  const [deleting, setDeleting] = useState<AccountWebhook | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const showFailed = useCallback(
    ({ id }: AccountWebhook) => setFailedId(id),
    [],
  );

  const webhooks = query.data ?? [];
  // From the list, so what a resend changes shows in the open modal.
  const withFailed = webhooks.find(({ id }) => id === failedId);
  const isFull = webhooks.length >= MAX_ACCOUNT_WEBHOOKS;

  const confirmDelete = () => {
    if (!deleting) return;
    deleteWebhook.mutate(deleting.id, {
      onSuccess: () => showSuccess(t("delete.done")),
      onSettled: () => setDeleting(null),
    });
  };

  return (
    <>
      <Panel
        title={t("panel.title")}
        description={t(isFull ? "panel.full" : "panel.description", {
          max: MAX_ACCOUNT_WEBHOOKS,
        })}
        icon={<ToneTile icon={FiWebhook} tone="info" />}
        data-cy="account-webhooks"
        actions={
          <Flex gap="2">
            <Button asChild size="sm" variant="outline">
              <RouterLink to={`${ROUTE_PATHS.apiReference}?surface=events`}>
                <Icon boxSize="3.5" aria-hidden>
                  <FiBookOpen />
                </Icon>
                {t("panel.catalogue")}
              </RouterLink>
            </Button>
            {webhooks.length > 0 ? (
              <Button
                size="sm"
                disabled={isFull}
                onClick={() => setEditing("new")}
              >
                <Icon boxSize="3.5" aria-hidden>
                  <FiPlus />
                </Icon>
                {t("panel.new")}
              </Button>
            ) : null}
          </Flex>
        }
      >
        {query.isPending ? (
          <DelayedSkeleton>
            <Stack
              gap="3"
              p="4"
              aria-hidden
              data-cy="account-webhooks-skeleton"
            >
              <Skeleton h="12" />
              <Skeleton h="12" />
              <Skeleton h="12" />
              <Skeleton h="12" />
            </Stack>
          </DelayedSkeleton>
        ) : query.isError ? (
          <Box p="4">
            <Notice
              tone="error"
              title={t("loadError.title")}
              action={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void query.refetch()}
                >
                  {t("loadError.retry")}
                </Button>
              }
            >
              {t("loadError.description")}
            </Notice>
          </Box>
        ) : webhooks.length === 0 ? (
          <EmptyState
            size="sm"
            icon={FiWebhook}
            title={t("empty.title")}
            description={t("empty.description")}
            actionLabel={t("panel.new")}
            onAction={() => setEditing("new")}
          />
        ) : (
          <Box as="ul" listStyleType="none">
            {webhooks.map((webhook) => (
              <AccountWebhookRow
                key={webhook.id}
                webhook={webhook}
                onEdit={setEditing}
                onDelete={setDeleting}
                onShowFailed={showFailed}
              />
            ))}
          </Box>
        )}
      </Panel>
      {editing ? (
        <AccountWebhookModal
          webhook={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {withFailed ? (
        <FailedDeliveriesModal
          webhook={withFailed}
          onClose={() => setFailedId(null)}
        />
      ) : null}
      <ConfirmDialog
        isOpen={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        title={t("delete.title")}
        description={t("delete.description", { url: deleting?.url ?? "" })}
        confirmLabel={t("row.delete")}
        isLoading={deleteWebhook.isPending}
        isDanger
      />
    </>
  );
}
