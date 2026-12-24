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
  useCustomFieldTemplate,
  useCustomFieldTemplates,
  useDeleteCustomFieldTemplate,
} from "@/modules/custom-fields/application/query/useCustomFieldTemplates";
import type { CustomFieldTemplate } from "@/modules/custom-fields/domain/entities/CustomField";
import { templatePath } from "@/modules/custom-fields/presentation/utils/templatePath";
import {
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
  const templates = query.data ?? [];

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
      <DeleteTemplateDialog
        template={deleting}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}

/** Says how many contacts and deals lose the fields. */
function DeleteTemplateDialog({
  template,
  onClose,
}: {
  template: CustomFieldTemplate | null;
  onClose: () => void;
}) {
  const { t } = useTranslation("customFields");
  const { showSuccess } = useNotify();
  const { data } = useCustomFieldTemplate(template?.id ?? null);
  const remove = useDeleteCustomFieldTemplate();
  return (
    <ConfirmDialog
      isOpen={template !== null}
      onClose={onClose}
      onConfirm={() => {
        if (!template) return;
        remove.mutate(template.id, {
          onSuccess: () => showSuccess(t("delete.done")),
          onSettled: onClose,
        });
      }}
      isLoading={remove.isPending}
      title={t("delete.title", { name: template?.name ?? "" })}
      description={
        data && data.contactCount + data.dealCount > 0
          ? t("delete.used", {
              contacts: t("delete.contacts", { count: data.contactCount }),
              deals: t("delete.deals", { count: data.dealCount }),
            })
          : t("delete.description")
      }
      confirmLabel={t("panel.delete")}
    />
  );
}
