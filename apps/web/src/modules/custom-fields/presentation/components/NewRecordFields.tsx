import { Button, Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { LinkTemplateButton } from "@/modules/custom-fields/presentation/components/LinkTemplateButton";
import { TemplateFields } from "@/modules/custom-fields/presentation/components/TemplateFields";
import type { NewRecordFieldsState } from "@/modules/custom-fields/presentation/hooks/useNewRecordFields";
import { useCanManageTemplates } from "../hooks/useCanManageTemplates";
import { Notice } from "@/shared/components/ui/Notice";

interface NewRecordFieldsProps {
  form: NewRecordFieldsState;
}

/** The custom fields in the form of a new contact or deal; admins can also
 *  create the first template here. */
export function NewRecordFields({ form }: NewRecordFieldsProps) {
  const { t } = useTranslation("customFields");
  const canManage = useCanManageTemplates();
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
  if (!form.isReady || (!form.hasAny && !canManage)) return null;
  return (
    <Stack
      as="section"
      aria-label={t("title")}
      gap="3"
      pt="4"
      borderTopWidth="1px"
      borderColor="border.subtle"
      data-cy="new-record-custom-fields"
    >
      <TemplateFields
        templates={form.templates}
        valueOf={form.valueOf}
        errorOf={form.errorOf}
        onChange={form.change}
        onUnlink={(id, done) => {
          form.unlink(id);
          done();
        }}
        unlinkDescription={t("record.confirmUnlink.newDescription")}
        linkAction={
          <LinkTemplateButton
            kind={form.kind}
            linkedIds={form.templates.map(({ id }) => id)}
            onLink={form.link}
          />
        }
      />
    </Stack>
  );
}
