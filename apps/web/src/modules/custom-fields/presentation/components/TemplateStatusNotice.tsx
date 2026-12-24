import { useEffect, useRef, useState } from "react";
import { Button } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  useApplyCustomFieldTemplate,
  useArchiveCustomFieldTemplate,
} from "@/modules/custom-fields/application/query/useCustomFieldTemplates";
import type { CustomFieldTemplateDetail } from "@/modules/custom-fields/domain/entities/CustomField";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { Notice } from "@/shared/components/ui/Notice";
import { useNotify } from "@/shared/hooks/useNotify";

interface TemplateStatusNoticeProps {
  template: CustomFieldTemplateDetail;
  /** What the action left. */
  onChange: (template: CustomFieldTemplateDetail) => void;
}

/** What the user must know of a saved template: it is archived, its changes
 *  are on the way to the records that have it, they stopped, or some records
 *  have an earlier version. */
export function TemplateStatusNotice({
  template,
  onChange,
}: TemplateStatusNoticeProps) {
  const { t } = useTranslation("customFields");
  const { showSuccess } = useNotify();
  const archive = useArchiveCustomFieldTemplate();
  const apply = useApplyCustomFieldTemplate();
  const [isConfirming, setConfirming] = useState(false);
  const { id, isArchived, rollout, outdatedCount: count } = template;
  const wasRunning = useRef(false);
  useEffect(() => {
    // A save made meanwhile for new links only leaves them one version behind.
    if (wasRunning.current && rollout === null && count === 0)
      showSuccess(t("rollout.done"));
    wasRunning.current = rollout === "RUNNING";
  }, [rollout, count, showSuccess, t]);
  const start = () =>
    apply.mutate(id, {
      onSuccess: (next) => {
        // A few records are done before the answer.
        if (next.rollout !== "FAILED")
          showSuccess(t(next.rollout ? "rollout.started" : "rollout.done"));
        onChange(next);
      },
      onSettled: () => setConfirming(false),
    });

  if (isArchived)
    return (
      <Notice
        action={
          <Button
            size="sm"
            variant="outline"
            loading={archive.isPending}
            onClick={() =>
              archive.mutate(
                { id, isArchived: false },
                {
                  onSuccess: (next) => {
                    showSuccess(t("archive.restored"));
                    onChange(next);
                  },
                },
              )
            }
          >
            {t("panel.restore")}
          </Button>
        }
      >
        {t("archive.notice")}
      </Notice>
    );
  if (rollout === "RUNNING")
    return (
      <Notice tone="info">
        {count > 0 ? t("rollout.running", { count }) : t("rollout.finishing")}
      </Notice>
    );
  if (count === 0) return null;
  const hasFailed = rollout === "FAILED";
  return (
    <>
      <Notice
        tone={hasFailed ? "error" : "info"}
        action={
          <Button
            size="sm"
            variant="outline"
            loading={apply.isPending}
            onClick={hasFailed ? start : () => setConfirming(true)}
          >
            {t(hasFailed ? "rollout.retry" : "rollout.apply")}
          </Button>
        }
      >
        {t(hasFailed ? "rollout.failed" : "rollout.outdated", { count })}
      </Notice>
      <ConfirmDialog
        isOpen={isConfirming}
        onClose={() => setConfirming(false)}
        onConfirm={start}
        isLoading={apply.isPending}
        isDanger={false}
        title={t("rollout.confirmTitle")}
        description={t("rollout.confirm", { count })}
        confirmLabel={t("rollout.apply")}
      />
    </>
  );
}
