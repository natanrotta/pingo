import { useContext, useMemo, useState } from "react";
import { Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { accountEventKind, readableEventTypes } from "@pingo/shared-types";
import { FeatureContext, useFeature } from "@/core/access/FeatureContext";
import { EventTypesField } from "@/shared/components/forms/EventTypesField";
import { FormField } from "@/shared/components/forms/FormField";
import { AppModal } from "@/shared/components/ui/AppModal";
import { CopyField } from "@/shared/components/ui/CopyField";
import { Notice } from "@/shared/components/ui/Notice";
import { useFormState } from "@/shared/hooks/useFormState";
import { useNotify } from "@/shared/hooks/useNotify";
import {
  useCreateAccountWebhook,
  useUpdateAccountWebhook,
} from "@/modules/webhooks/application/query/useAccountWebhooks";
import type { AccountWebhook } from "@/modules/webhooks/domain/entities/AccountWebhook";
import { PipelinesField } from "@/modules/webhooks/presentation/components/PipelinesField";
import {
  toWebhookForm,
  toWebhookInput,
  webhookValidators,
  type WebhookForm,
} from "@/modules/webhooks/presentation/utils/webhookForm";

interface AccountWebhookModalProps {
  /** The one to edit; `null` makes a new one. */
  webhook: AccountWebhook | null;
  onClose: () => void;
}

/**
 * A webhook of the account: where it posts, what it hears and of which
 * pipelines. Once created, or with another URL, its secret is shown here
 * once, to be copied.
 * Mounted while open: each opening starts from what is saved.
 */
export function AccountWebhookModal({
  webhook,
  onClose,
}: AccountWebhookModalProps) {
  const { t } = useTranslation("webhooks");
  const { t: tc } = useTranslation("common");
  const { showSuccess } = useNotify();
  const createWebhook = useCreateAccountWebhook();
  const updateWebhook = useUpdateAccountWebhook();
  const features = useContext(FeatureContext);
  const hasPipelines = useFeature("PIPELINE");
  const options = useMemo(() => readableEventTypes(features, true), [features]);
  const [secret, setSecret] = useState<string | null>(null);
  const { formData, errors, setField, validate } = useFormState<WebhookForm>(
    toWebhookForm(webhook),
    webhookValidators,
  );
  const isSaving = createWebhook.isPending || updateWebhook.isPending;
  const showsPipelines =
    hasPipelines &&
    formData.eventTypes.some((type) => accountEventKind(type) === "deal");

  const handleSave = () => {
    if (!validate()) return;
    const input = toWebhookInput(formData);
    if (webhook) {
      updateWebhook.mutate(
        { id: webhook.id, input },
        {
          onSuccess: (saved) => {
            showSuccess(t("form.saved"));
            if (saved.secret) setSecret(saved.secret);
            else onClose();
            updateWebhook.reset();
          },
        },
      );
      return;
    }
    createWebhook.mutate(input, {
      onSuccess: (created) => {
        setSecret(created.secret);
        // The mutation would keep the secret until this modal closes.
        createWebhook.reset();
      },
    });
  };

  if (secret !== null) {
    return (
      <AppModal
        isOpen
        onClose={onClose}
        title={t(webhook ? "secret.newTitle" : "secret.title")}
        primaryActionLabel={t("secret.done")}
        onPrimaryAction={onClose}
        // A stray click must not lose a value that is never shown again.
        isDismissible={false}
      >
        <Stack gap="4">
          <Notice>{t("secret.warning")}</Notice>
          <CopyField
            label={t("secret.label")}
            copyLabel={t("secret.copy")}
            value={secret}
          />
        </Stack>
      </AppModal>
    );
  }

  return (
    <AppModal
      isOpen
      onClose={onClose}
      title={t(webhook ? "form.editTitle" : "form.newTitle")}
      primaryActionLabel={webhook ? tc("actions.save") : t("form.create")}
      onPrimaryAction={handleSave}
      submitOnEnter
      isPrimaryLoading={isSaving}
      // The answer carries the only copy of the secret: it must land here.
      isLocked={isSaving}
      scrollBehavior="inside"
      isBodyFlush
      size="lg"
    >
      <Stack gap="6" p="4.5">
        <FormField
          label={t("form.url")}
          type="url"
          inputMode="url"
          placeholder="https://"
          autoComplete="off"
          spellCheck={false}
          autoFocus={!webhook}
          textStyle="mono"
          value={formData.url}
          onChange={(value) => setField("url", value)}
          error={errors.url ? t("form.errors.url") : undefined}
          helperText={
            webhook && formData.url.trim() !== webhook.url
              ? t("form.urlChanged")
              : undefined
          }
        />
        <EventTypesField
          options={options}
          value={formData.eventTypes}
          onChange={(value) => setField("eventTypes", value)}
          error={errors.eventTypes ? t("form.errors.events") : undefined}
        />
        {showsPipelines ? (
          <PipelinesField
            scope={formData.scope}
            onScopeChange={(value) => setField("scope", value)}
            value={formData.pipelineIds}
            onChange={(value) => setField("pipelineIds", value)}
            error={errors.pipelineIds ? t("form.errors.pipelines") : undefined}
          />
        ) : null}
      </Stack>
    </AppModal>
  );
}
