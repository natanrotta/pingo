import { useTranslation } from "react-i18next";
import {
  useCustomFieldTemplate,
  useDeleteCustomFieldTemplate,
} from "@/modules/custom-fields/application/query/useCustomFieldTemplates";
import type { CustomFieldTemplate } from "@/modules/custom-fields/domain/entities/CustomField";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { useNotify } from "@/shared/hooks/useNotify";

/** Says how many contacts and deals lose the fields. */
export function DeleteTemplateDialog({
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
