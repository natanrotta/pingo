import { useState } from "react";
import { Skeleton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  useCustomFieldTemplate,
  useDeleteCustomFieldTemplate,
} from "@/modules/custom-fields/application/query/useCustomFieldTemplates";
import type {
  CustomFieldTemplate,
  CustomFieldTemplateDetail,
} from "@/modules/custom-fields/domain/entities/CustomField";
import { useUsageText } from "@/modules/custom-fields/presentation/hooks/useUsageText";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { Notice } from "@/shared/components/ui/Notice";
import { useNotify } from "@/shared/hooks/useNotify";

/** A template, archived or not, and everything answered with it: who loses
 *  what is said first, and its name is written to confirm. */
export function DeleteTemplateDialog({
  template,
  onClose,
}: {
  template: CustomFieldTemplate | null;
  onClose: () => void;
}) {
  const { t } = useTranslation("customFields");
  const { showSuccess } = useNotify();
  const { data, isError, isFetching, refetch } = useCustomFieldTemplate(
    template?.id ?? null,
  );
  const remove = useDeleteCustomFieldTemplate();
  // Kept while the dialog fades out, when there is no template anymore.
  const [shown, setShown] = useState({ name: "", detail: data });
  if (template && (shown.name !== template.name || shown.detail !== data))
    setShown({ name: template.name, detail: data });
  const { name, detail } = shown;
  const shared = {
    isOpen: template !== null,
    onClose,
    title: t("delete.title", { name }),
  };
  // Nobody deletes without knowing who loses the data.
  if (isError && !data)
    return (
      <ConfirmDialog
        {...shared}
        onConfirm={() => void refetch()}
        isLoading={isFetching}
        isDanger={false}
        description={t("loadError.description")}
        confirmLabel={t("loadError.retry")}
      />
    );
  return (
    <ConfirmDialog
      {...shared}
      onConfirm={() => {
        if (!template) return;
        remove.mutate(template.id, {
          onSuccess: () => showSuccess(t("delete.done")),
          onSettled: onClose,
        });
      }}
      isLoading={remove.isPending || !detail}
      description={
        detail ? (
          <DeletionLoss template={detail} />
        ) : (
          <Skeleton h="20" aria-hidden />
        )
      }
      typeToConfirm={name}
      confirmLabel={t("panel.delete")}
    />
  );
}

function DeletionLoss({ template }: { template: CustomFieldTemplateDetail }) {
  const { t } = useTranslation("customFields");
  const usage = useUsageText()(template);
  const { contactCount, dealCount, unlinkedCount, isArchived } = template;
  const count = contactCount + dealCount;
  if (count + unlinkedCount === 0) return <Text>{t("delete.unused")}</Text>;
  return (
    <Stack gap="3">
      <Notice
        tone="error"
        title={count > 0 ? t("delete.loss", { count, usage }) : undefined}
      >
        {count > 0 ? `${t("delete.lossHint")} ` : null}
        {unlinkedCount > 0
          ? `${t("delete.unlinked", { count: unlinkedCount })} `
          : null}
        {t("delete.noWayBack")}
      </Notice>
      {isArchived ? null : <Text>{t("delete.archiveInstead")}</Text>}
    </Stack>
  );
}
