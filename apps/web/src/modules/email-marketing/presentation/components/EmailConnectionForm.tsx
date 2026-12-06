import { useState, type FormEvent } from "react";
import { Box, Button, chakra, Flex, SimpleGrid, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FormField } from "@/shared/components/forms/FormField";
import { SecretField } from "@/shared/components/forms/SecretField";
import { Notice } from "@/shared/components/ui/Notice";
import { useNotify } from "@/shared/hooks/useNotify";
import type { EmailConnection } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { useSaveEmailConnection } from "@/modules/email-marketing/presentation/hooks/useEmailConnection";
import {
  connectionFailure,
  validateConnection,
  type ConnectionDraft,
  type ConnectionErrors,
  type ConnectionField,
} from "@/modules/email-marketing/presentation/utils/connectionForm";

interface EmailConnectionFormProps {
  /** The connection whose key is replaced; absent to connect. */
  current?: EmailConnection;
  onCancel?: () => void;
  onSaved?: () => void;
}

/**
 * Connects the account to MillionSend, or replaces its key: the key and the
 * sender. MillionSend checks the key and that the sender's domain can send
 * campaigns before anything is saved; a refusal is shown on its field.
 */
export function EmailConnectionForm({
  current,
  onCancel,
  onSaved,
}: EmailConnectionFormProps) {
  const { t } = useTranslation("emailMarketing");
  const { t: tc } = useTranslation("common");
  const { showSuccess, showError } = useNotify();
  const save = useSaveEmailConnection();
  const [draft, setDraft] = useState<ConnectionDraft>({
    apiKey: "",
    fromName: current?.fromName ?? "",
    fromEmail: current?.fromEmail ?? "",
    replyTo: current?.replyTo ?? "",
  });
  const [errors, setErrors] = useState<ConnectionErrors>({});
  const [sendingDomains, setSendingDomains] = useState<string[] | null>(null);

  const change = (field: ConnectionField) => (value: string) => {
    setDraft((state) => ({ ...state, [field]: value }));
    setErrors((state) => ({ ...state, [field]: undefined }));
    if (field === "fromEmail") setSendingDomains(null);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const invalid = validateConnection(draft, true);
    if (Object.keys(invalid).length > 0) {
      setErrors(
        Object.fromEntries(
          Object.entries(invalid).map(([field, key]) => [field, t(key)]),
        ),
      );
      return;
    }
    save.mutate(
      {
        apiKey: draft.apiKey.trim(),
        fromName: draft.fromName.trim(),
        fromEmail: draft.fromEmail.trim(),
        replyTo: draft.replyTo.trim() || null,
      },
      {
        onSuccess: () => {
          showSuccess(current ? t("connection.keyReplaced") : t("connection.connected"));
          onSaved?.();
        },
        onError: (error) => {
          const failure = connectionFailure(error);
          if (!failure) return showError(error);
          setErrors(failure.fields);
          setSendingDomains(failure.sendingDomains);
        },
      },
    );
  };

  return (
    <chakra.form onSubmit={handleSubmit} noValidate data-cy="email-connection-form">
      <Flex direction="column" gap="4">
        <SecretField
          label={t("connection.apiKey")}
          value={draft.apiKey}
          onChange={change("apiKey")}
          placeholder="ms_..."
          helperText={t("connection.apiKeyHelper")}
          error={errors.apiKey}
          disabled={save.isPending}
        />
        <SimpleGrid columns={{ base: 1, md: 2 }} gap="3.5">
          <FormField
            label={t("connection.fromName")}
            value={draft.fromName}
            onChange={change("fromName")}
            error={errors.fromName}
            maxLength={120}
            disabled={save.isPending}
          />
          <FormField
            label={t("connection.fromEmail")}
            type="email"
            value={draft.fromEmail}
            onChange={change("fromEmail")}
            error={errors.fromEmail}
            helperText={t("connection.fromEmailHelper")}
            maxLength={254}
            disabled={save.isPending}
          />
          <FormField
            label={t("connection.replyTo")}
            type="email"
            value={draft.replyTo}
            onChange={change("replyTo")}
            error={errors.replyTo}
            helperText={t("connection.replyToHelper")}
            maxLength={254}
            disabled={save.isPending}
          />
        </SimpleGrid>
        {sendingDomains ? (
          <Notice tone="warning" title={t("connection.domainNotVerified")}>
            {sendingDomains.length > 0 ? (
              <Box>
                <Text>{t("connection.sendingDomains")}</Text>
                <Text fontWeight="600" data-cy="email-sending-domains">
                  {sendingDomains.join(", ")}
                </Text>
              </Box>
            ) : (
              <Text>{t("connection.noSendingDomain")}</Text>
            )}
          </Notice>
        ) : null}
        <Flex justify="flex-end" gap="2">
          {onCancel ? (
            <Button variant="ghost" size="sm" onClick={onCancel} disabled={save.isPending}>
              {tc("actions.cancel")}
            </Button>
          ) : null}
          <Button type="submit" size="sm" loading={save.isPending} data-cy="email-connection-save">
            {current ? t("connection.replaceKey") : t("connection.connect")}
          </Button>
        </Flex>
      </Flex>
    </chakra.form>
  );
}
