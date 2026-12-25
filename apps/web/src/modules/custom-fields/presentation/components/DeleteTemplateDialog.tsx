import { useTranslation } from "react-i18next";
import {
  useCustomFieldTemplate,
  useDeleteCustomFieldTemplate,
} from "@/modules/custom-fields/application/query/useCustomFieldTemplates";
import type { CustomFieldTemplate } from "@/modules/custom-fields/domain/entities/CustomField";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { useNotify } from "@/shared/hooks/useNotify";

/** One that records have, or had, is archived instead: its answers would go
 *  with it. */
export function DeleteTemplateDialog({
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
