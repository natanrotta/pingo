import { RetryNotice } from "@/shared/components/ui/RetryNotice";
import { Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { LinkTemplateButton } from "@/modules/custom-fields/presentation/components/LinkTemplateButton";
import { TemplateFields } from "@/modules/custom-fields/presentation/components/TemplateFields";
import type { NewRecordFieldsState } from "@/modules/custom-fields/presentation/hooks/useNewRecordFields";

interface NewRecordFieldsProps {
  form: NewRecordFieldsState;
}

/** The custom fields in the form of a new contact or deal, where the first
 *  template can be created too. */
export function NewRecordFields({ form }: NewRecordFieldsProps) {
  const { t } = useTranslation("customFields");
  if (form.isError)
    return (
      <RetryNotice
        title={t("loadError.title")}
        description={t("loadError.description")}
        retryLabel={t("loadError.retry")}
        onRetry={form.refetch}
      />
    );
  if (!form.isReady) return null;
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
