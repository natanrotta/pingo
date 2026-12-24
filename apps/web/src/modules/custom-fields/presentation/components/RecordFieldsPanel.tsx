import { useState } from "react";
import { Button, Flex, Skeleton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { LinkTemplateButton } from "@/modules/custom-fields/presentation/components/LinkTemplateButton";
import { TemplateFieldsCard } from "@/modules/custom-fields/presentation/components/TemplateFieldsCard";
import type { RecordFieldsFormState } from "@/modules/custom-fields/presentation/hooks/useRecordFieldsForm";
import { isBlank } from "@/modules/custom-fields/presentation/utils/fieldValue";
import { FiListOrdered } from "@/shared/components/icons";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { Notice } from "@/shared/components/ui/Notice";

interface RecordFieldsPanelProps {
  form: RecordFieldsFormState;
}

/** The "Campos personalizados" tab of a contact or a deal that exists: the
 *  templates linked to it, to fill, link and take out. */
export function RecordFieldsPanel({ form }: RecordFieldsPanelProps) {
  const { t } = useTranslation("customFields");
  const [leaving, setLeaving] = useState<{ id: string; name: string } | null>(
    null,
  );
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

  return (
    <Stack gap="4" data-cy="custom-fields-panel">
      <Flex align="center" justify="space-between" gap="4">
        <Text fontSize="sm" color="text.muted">
          {t("record.description")}
        </Text>
        <LinkTemplateButton
          kind={form.kind}
          linkedIds={templates.map(({ id }) => id)}
          onLink={form.link}
          isLoading={form.isLinking}
        />
      </Flex>
      {form.isMissing ? <Notice>{t("record.missing")}</Notice> : null}
      {templates.length === 0 ? (
        <EmptyState
          size="sm"
          icon={FiListOrdered}
          title={t("record.empty.title")}
          description={t("record.empty.description")}
        />
      ) : (
        templates.map((template) => (
          <TemplateFieldsCard
            key={template.id}
            template={template}
            valueOf={form.valueOf}
            errorOf={form.errorOf}
            onChange={form.change}
            onUnlink={() =>
              template.fields.some((field) => !isBlank(form.valueOf(field)))
                ? setLeaving(template)
                : form.unlink(template.id, () => undefined)
            }
            isDisabled={form.isLinking}
          />
        ))
      )}
      <ConfirmDialog
        isOpen={leaving !== null}
        onClose={() => setLeaving(null)}
        onConfirm={() => {
          if (leaving) form.unlink(leaving.id, () => setLeaving(null));
        }}
        isLoading={form.isLinking}
        title={t("record.confirmUnlink.title", { name: leaving?.name ?? "" })}
        description={t("record.confirmUnlink.description")}
        confirmLabel={t("record.confirmUnlink.confirm")}
      />
    </Stack>
  );
}
