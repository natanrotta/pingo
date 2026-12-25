import { Button, Skeleton, Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { LinkTemplateButton } from "@/modules/custom-fields/presentation/components/LinkTemplateButton";
import { TemplateFields } from "@/modules/custom-fields/presentation/components/TemplateFields";
import type { RecordFieldsFormState } from "@/modules/custom-fields/presentation/hooks/useRecordFieldsForm";
import { FiLayoutTemplate } from "@/shared/components/icons";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { Notice } from "@/shared/components/ui/Notice";

interface RecordFieldsPanelProps {
  form: RecordFieldsFormState;
}

/** The "Campos personalizados" tab of a contact or a deal that exists: the
 *  templates linked to it, to fill, link and take out. */
export function RecordFieldsPanel({ form }: RecordFieldsPanelProps) {
  const { t } = useTranslation("customFields");
  const { templates } = form;

  if (form.isError)
    return (
      <Notice
        tone="error"
        title={t("loadError.title")}
        action={
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={form.refetch}
          >
            {t("loadError.retry")}
          </Button>
        }
      >
        {t("loadError.description")}
      </Notice>
    );
  if (form.isLoading)
    return (
      <Stack gap="4" aria-hidden data-cy="custom-fields-skeleton">
        <Skeleton h="8" />
        <Skeleton h="40" borderRadius="xl" />
      </Stack>
    );

  const linkAction = (
    <LinkTemplateButton
      kind={form.kind}
      linkedIds={templates.map(({ id }) => id)}
      onLink={form.link}
      isLoading={form.isLinking}
    />
  );
  return (
    <Stack gap="4" data-cy="custom-fields-panel">
      {form.isMissing ? <Notice>{t("record.missing")}</Notice> : null}
      <TemplateFields
        templates={templates}
        valueOf={form.valueOf}
        errorOf={form.errorOf}
        onChange={form.change}
        onUnlink={form.unlink}
        isDisabled={form.isLinking}
        linkAction={linkAction}
        emptyState={
          <EmptyState
            size="sm"
            icon={FiLayoutTemplate}
            title={t("record.empty.title")}
            description={t("record.empty.description")}
          />
        }
      />
    </Stack>
  );
}
