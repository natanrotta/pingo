import { useState } from "react";
import {
  Box,
  Button,
  Flex,
  Link,
  Skeleton,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import {
  useArchiveCustomFieldTemplate,
  useCustomFieldTemplate,
  useCustomFieldTemplates,
  useDeleteCustomFieldTemplate,
} from "@/modules/custom-fields/application/query/useCustomFieldTemplates";
import type { CustomFieldTemplate } from "@/modules/custom-fields/domain/entities/CustomField";
import { templatePath } from "@/modules/custom-fields/presentation/utils/templatePath";
import {
  FiArchive,
  FiArchiveRestore,
  FiEdit2,
  FiListOrdered,
  FiPlus,
  FiTrash2,
} from "@/shared/components/icons";
import { ActionMenu } from "@/shared/components/ui/ActionMenu";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { Notice } from "@/shared/components/ui/Notice";
import { Panel } from "@/shared/components/ui/Panel";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { useNotify } from "@/shared/hooks/useNotify";

/** Configurações › Campos personalizados: the account's templates. */
export function TemplatesPanel() {
  const { t } = useTranslation("customFields");
  const query = useCustomFieldTemplates();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState<CustomFieldTemplate | null>(null);
  const open = (id: string | null) => navigate(templatePath(id));
  const [archiving, setArchiving] = useState<CustomFieldTemplate | null>(null);
  const archive = useArchiveCustomFieldTemplate();
  const { showSuccess } = useNotify();
  const setArchived = (id: string, isArchived: boolean) =>
    archive.mutate(
      { id, isArchived },
      {
        onSuccess: () =>
          showSuccess(t(isArchived ? "archive.done" : "archive.restored")),
        onSettled: () => setArchiving(null),
      },
    );
  const all = query.data ?? [];
  // The archived ones last.
  const templates = [
    ...all.filter(({ isArchived }) => !isArchived),
    ...all.filter(({ isArchived }) => isArchived),
  ];

  return (
    <>
      <Panel
        title={t("panel.title")}
        description={t("panel.description")}
        actions={
          <Button asChild size="sm" data-cy="custom-template-new">
            <RouterLink to={templatePath(null)}>
              <FiPlus aria-hidden />
              {t("panel.new")}
            </RouterLink>
          </Button>
        }
      >
        {query.isError ? (
          <Box p="5">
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
        ) : query.isPending ? (
          <Stack gap="3" p="5" aria-hidden data-cy="custom-templates-skeleton">
            <Skeleton h="12" />
            <Skeleton h="12" />
            <Skeleton h="12" />
          </Stack>
        ) : templates.length === 0 ? (
          <EmptyState
            icon={FiListOrdered}
            title={t("panel.empty.title")}
            description={t("panel.empty.description")}
            actionLabel={t("panel.new")}
            onAction={() => open(null)}
          />
        ) : (
          <Box as="ul" listStyleType="none" data-cy="custom-templates">
            {templates.map((template, index) => (
              <Flex
                as="li"
                key={template.id}
                align="center"
                gap="4"
                px="5"
                py="3.5"
                borderTopWidth={index === 0 ? 0 : "1px"}
                borderColor="border.subtle"
              >
                <Box flex="1" minW={0}>
                  <Link
                    asChild
                    display="block"
                    maxW="full"
                    truncate
                    fontSize="sm"
                    fontWeight="semibold"
                    color="text.primary"
                  >
                    <RouterLink to={templatePath(template.id)}>
                      {template.name}
                    </RouterLink>
                  </Link>
                  <Text fontSize="xs" color="text.muted" truncate>
                    {t("fields.count", { count: template.fields.length })}
                    {template.description ? ` · ${template.description}` : ""}
                  </Text>
                </Box>
                <Flex gap="1.5" wrap="wrap" justify="flex-end">
                  {template.isArchived ? (
                    <StatusBadge
                      status="neutral"
                      label={t("panel.archived")}
                      hideDot
                    />
                  ) : null}
                  {template.appliesToContacts ? (
                    <StatusBadge
                      status="info"
                      label={t("panel.contacts")}
                      hideDot
                    />
                  ) : null}
                  {template.appliesToDeals ? (
                    <StatusBadge
                      status="info"
                      label={t("panel.deals")}
                      hideDot
                    />
                  ) : null}
                </Flex>
                <ActionMenu
                  triggerLabel={t("panel.actions", { name: template.name })}
                  items={[
                    {
                      label: t("panel.edit"),
                      icon: FiEdit2,
                      onClick: () => open(template.id),
                    },
                    template.isArchived
                      ? {
                          label: t("panel.restore"),
                          icon: FiArchiveRestore,
                          onClick: () => setArchived(template.id, false),
                        }
                      : {
                          label: t("panel.archive"),
                          icon: FiArchive,
                          onClick: () => setArchiving(template),
                        },
                    {
                      label: t("panel.delete"),
                      icon: FiTrash2,
                      isDanger: true,
                      onClick: () => setDeleting(template),
                    },
                  ]}
                />
              </Flex>
            ))}
          </Box>
        )}
      </Panel>
      <ConfirmDialog
        isOpen={archiving !== null}
        onClose={() => setArchiving(null)}
        onConfirm={() => {
          if (archiving) setArchived(archiving.id, true);
        }}
        isLoading={archive.isPending}
        isDanger={false}
        title={t("archive.title", { name: archiving?.name ?? "" })}
        description={t("archive.description")}
        confirmLabel={t("panel.archive")}
      />
      <DeleteTemplateDialog
        template={deleting}
        onClose={() => setDeleting(null)}
        onArchive={(id) => setArchived(id, true)}
        isArchiving={archive.isPending}
      />
    </>
  );
}

/** One that records have, or had, is archived instead: its answers would go
 *  with it. */
function DeleteTemplateDialog({
  template,
  onClose,
  onArchive,
  isArchiving,
}: {
  template: CustomFieldTemplate | null;
  onClose: () => void;
  onArchive: (id: string) => void;
  isArchiving: boolean;
}) {
  const { t } = useTranslation("customFields");
  const { showSuccess } = useNotify();
  const { data, isError } = useCustomFieldTemplate(template?.id ?? null);
  const remove = useDeleteCustomFieldTemplate();
  const isInUse = data?.isInUse ?? false;
  const canArchive = isInUse && !template?.isArchived;
  const name = template?.name ?? "";
  return (
    <ConfirmDialog
      isOpen={template !== null}
      onClose={onClose}
      onConfirm={() => {
        if (!template) return;
        if (isInUse) {
          if (canArchive) onArchive(template.id);
          onClose();
          return;
        }
        remove.mutate(template.id, {
          onSuccess: () => showSuccess(t("delete.done")),
          onSettled: onClose,
        });
      }}
      // Which of the two it is, is not known yet.
      isLoading={remove.isPending || isArchiving || (!data && !isError)}
      isDanger={!isInUse}
      title={t(isInUse ? "delete.usedTitle" : "delete.title", { name })}
      description={t(
        !isInUse
          ? "delete.description"
          : canArchive
            ? "delete.used"
            : "delete.usedArchived",
      )}
      confirmLabel={t(
        !isInUse
          ? "panel.delete"
          : canArchive
            ? "panel.archive"
            : "delete.understood",
      )}
    />
  );
}
