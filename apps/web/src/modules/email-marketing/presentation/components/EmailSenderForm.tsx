import { useState, type FormEvent } from "react";
import { Button, chakra, Flex, SimpleGrid } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FormField } from "@/shared/components/forms/FormField";
import { Panel } from "@/shared/components/ui/Panel";
import { useNotify } from "@/shared/hooks/useNotify";
import type { EmailConnection } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { useUpdateEmailSender } from "@/modules/email-marketing/presentation/hooks/useEmailConnection";
import {
  connectionFailure,
  validateConnection,
  type ConnectionErrors,
} from "@/modules/email-marketing/presentation/utils/connectionForm";

interface EmailSenderFormProps {
  connection: EmailConnection;
}

type SenderField = "fromName" | "fromEmail" | "replyTo";

const FORM_ID = "email-sender-form";

/** The sender of the account's e-mails, saved only while it changed. A new
 *  domain is checked with MillionSend first. */
export function EmailSenderForm({ connection }: EmailSenderFormProps) {
  const { t } = useTranslation("emailMarketing");
  const { t: tc } = useTranslation("common");
  const { showSuccess, showError } = useNotify();
  const update = useUpdateEmailSender();
  const saved = {
    fromName: connection.fromName,
    fromEmail: connection.fromEmail,
    replyTo: connection.replyTo ?? "",
  };
  // `null` while untouched: the fields follow the saved sender.
  const [draft, setDraft] = useState<typeof saved | null>(null);
  const [errors, setErrors] = useState<ConnectionErrors>({});
  const value = draft ?? saved;
  const isDirty =
    value.fromName.trim() !== saved.fromName ||
    value.fromEmail.trim() !== saved.fromEmail ||
    value.replyTo.trim() !== saved.replyTo;

  const change = (field: SenderField) => (next: string) => {
    setDraft({ ...value, [field]: next });
    setErrors((state) => ({ ...state, [field]: undefined }));
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!isDirty || update.isPending) return;
    const invalid = validateConnection({ ...value, apiKey: "" }, false);
    if (Object.keys(invalid).length > 0) {
      setErrors(
        Object.fromEntries(
          Object.entries(invalid).map(([field, key]) => [field, t(key)]),
        ),
      );
      return;
    }
    update.mutate(
      {
        fromName: value.fromName.trim(),
        fromEmail: value.fromEmail.trim(),
        replyTo: value.replyTo.trim() || null,
      },
      {
        onSuccess: () => {
          setDraft(null);
          showSuccess(t("connection.senderSaved"));
        },
        onError: (error) => {
          const failure = connectionFailure(error);
          if (!failure) return showError(error);
          const fields = { ...failure.fields };
          if (failure.sendingDomains?.length) {
            fields.fromEmail = `${fields.fromEmail ?? ""} ${t(
              "connection.sendingDomainsInline",
              { domains: failure.sendingDomains.join(", ") },
            )}`.trim();
          }
          setErrors(fields);
        },
      },
    );
  };

  return (
    <Panel
      title={t("connection.sender")}
      description={t("connection.senderDescription")}
      actions={
        <Flex gap="2">
          {isDirty ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setDraft(null);
                setErrors({});
              }}
              disabled={update.isPending}
            >
              {tc("actions.cancel")}
            </Button>
          ) : null}
          <Button
            type="submit"
            form={FORM_ID}
            size="sm"
            loading={update.isPending}
            disabled={!isDirty}
            data-cy="email-sender-save"
          >
            {tc("actions.save")}
          </Button>
        </Flex>
      }
    >
      <chakra.form
        id={FORM_ID}
        onSubmit={handleSubmit}
        noValidate
        px="5"
        py="5"
        data-cy="email-sender-form"
      >
        <SimpleGrid columns={{ base: 1, md: 3 }} gap="3.5">
          <FormField
            label={t("connection.fromName")}
            value={value.fromName}
            onChange={change("fromName")}
            error={errors.fromName}
            maxLength={120}
          />
          <FormField
            label={t("connection.fromEmail")}
            type="email"
            value={value.fromEmail}
            onChange={change("fromEmail")}
            error={errors.fromEmail}
            maxLength={254}
          />
          <FormField
            label={t("connection.replyTo")}
            type="email"
            value={value.replyTo}
            onChange={change("replyTo")}
            error={errors.replyTo}
            maxLength={254}
          />
        </SimpleGrid>
      </chakra.form>
    </Panel>
  );
}
