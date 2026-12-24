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
  const [leaving, setLeaving] = useState<{
    id: string;
    name: string;
    isArchived: boolean;
  } | null>(null);
  const [upgrading, setUpgrading] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [hiding, setHiding] = useState<{
    templateId: string;
    id: string;
    label: string;
    isArchived: boolean;
  } | null>(null);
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
            onRemoveField={({ id, label }) =>
              setHiding({
                templateId: template.id,
                id,
                label,
                isArchived: template.isArchived,
              })
            }
            notice={
              template.isOutdated ? (
                <Notice
                  tone="info"
                  action={
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      // A field that leaves would take what was typed in it.
                      disabled={form.hasChanges || form.isLinking}
                      onClick={() => setUpgrading(template)}
                    >
                      {t("record.upgrade")}
                    </Button>
                  }
                >
                  {t(
                    form.hasChanges
                      ? "record.outdatedUnsaved"
                      : "record.outdated",
                  )}
                </Notice>
              ) : null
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
        description={t(
          leaving?.isArchived
            ? "record.confirmUnlink.archived"
            : "record.confirmUnlink.description",
        )}
        confirmLabel={t("record.confirmUnlink.confirm")}
      />
      <ConfirmDialog
        isOpen={upgrading !== null}
        onClose={() => setUpgrading(null)}
        onConfirm={() => {
          if (upgrading) form.upgrade(upgrading.id, () => setUpgrading(null));
        }}
        isLoading={form.isLinking}
        isDanger={false}
        title={t("record.confirmUpgrade.title", {
          name: upgrading?.name ?? "",
        })}
        description={t("record.confirmUpgrade.description")}
        confirmLabel={t("record.confirmUpgrade.confirm")}
      />
      <ConfirmDialog
        isOpen={hiding !== null}
        onClose={() => setHiding(null)}
        onConfirm={() => {
          if (hiding)
            form.hideField(hiding.templateId, hiding.id, () => setHiding(null));
        }}
        isLoading={form.isLinking}
        title={t("record.confirmHide.title", { name: hiding?.label ?? "" })}
        description={t(
          hiding?.isArchived
            ? "record.confirmHide.archived"
            : "record.confirmHide.description",
        )}
        confirmLabel={t("record.confirmHide.confirm")}
      />
    </Stack>
  );
}
