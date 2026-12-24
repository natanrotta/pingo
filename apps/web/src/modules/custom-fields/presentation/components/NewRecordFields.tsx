import { Button, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { LinkTemplateButton } from "@/modules/custom-fields/presentation/components/LinkTemplateButton";
import { TemplateFieldsCard } from "@/modules/custom-fields/presentation/components/TemplateFieldsCard";
import type { NewRecordFieldsState } from "@/modules/custom-fields/presentation/hooks/useNewRecordFields";
import { Notice } from "@/shared/components/ui/Notice";

interface NewRecordFieldsProps {
  form: NewRecordFieldsState;
}

/** The custom fields in the form of a new contact or deal; nothing while the
 *  account has no template. */
export function NewRecordFields({ form }: NewRecordFieldsProps) {
  const { t } = useTranslation("customFields");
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
  if (!form.hasAny) return null;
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
      <Flex align="center" justify="space-between" gap="4">
        <Text fontSize="sm" fontWeight="semibold" color="text.primary">
          {t("title")}
        </Text>
        <LinkTemplateButton
          kind={form.kind}
          linkedIds={form.templates.map(({ id }) => id)}
          onLink={form.link}
        />
      </Flex>
      {form.templates.map((template) => (
        <TemplateFieldsCard
          key={template.id}
          template={template}
          valueOf={form.valueOf}
          errorOf={form.errorOf}
          onChange={form.change}
          onUnlink={() => form.unlink(template.id)}
        />
      ))}
    </Stack>
  );
}
