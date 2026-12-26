import { FieldError } from "@/shared/components/forms/FieldError";
import { useCallback, useMemo, useState } from "react";
import { Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { API_TOKEN_AGENT_ACCESS } from "@pingo/shared-types";
import { CheckboxField } from "@/shared/components/forms/CheckboxField";
import { FormField } from "@/shared/components/forms/FormField";
import { AppModal } from "@/shared/components/ui/AppModal";
import { CopyField } from "@/shared/components/ui/CopyField";
import { AgentAvatar } from "@/shared/components/ui/AgentAvatar";
import { Notice } from "@/shared/components/ui/Notice";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { useFormState } from "@/shared/hooks/useFormState";
import { useCreateApiToken } from "@/modules/account/presentation/hooks/useApiTokens";
import {
  apiTokenValidators,
  buildApiTokenInput,
  INITIAL_API_TOKEN_FORM,
  type ApiTokenForm,
} from "@/modules/account/presentation/utils/apiTokenForm";

/** Adds or removes a value, keeping the order of the rest. */
function toggle<T>(values: T[], value: T, isOn: boolean): T[] {
  const others = values.filter((item) => item !== value);
  return isOn ? [...others, value] : others;
}

export interface CreatedToken {
  id: string;
  token: string;
}

interface CreateApiTokenModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The account's agents, to choose which ones the token connects as. */
  agents: { id: string; name: string; color: number }[];
  /** Receives the clear token, which the screen shows until it closes. */
  onCreated: (created: CreatedToken) => void;
}

/**
 * A token: its name and which agents it connects as. What an agent may do is
 * the agent's own policy, never the token's. Once created, its value is shown here once, to be copied.
 */
export function CreateApiTokenModal({
  isOpen,
  onClose,
  agents,
  onCreated,
}: CreateApiTokenModalProps) {
  const { t } = useTranslation("settings");
  const createToken = useCreateApiToken();
  const { formData, errors, setField, validate, reset } =
    useFormState<ApiTokenForm>(INITIAL_API_TOKEN_FORM, apiTokenValidators);
  const [token, setToken] = useState<string | null>(null);

  const handleClose = useCallback(() => {
    reset();
    setToken(null);
    onClose();
  }, [reset, onClose]);

  const handleCreate = () => {
    if (!validate()) return;
    createToken.mutate(buildApiTokenInput(formData), {
      onSuccess: ({ token: value, apiToken }) => {
        setToken(value);
        onCreated({ id: apiToken.id, token: value });
        // The mutation would keep the token until this page closes.
        createToken.reset();
      },
    });
  };

  const isSelected = formData.agentAccess === "selected";
  const accessOptions = useMemo(
    () =>
      API_TOKEN_AGENT_ACCESS.map((access) => ({
        value: access,
        label: t(`apiToken.access.${access}`),
      })),
    [t],
  );

  if (token !== null) {
    return (
      <AppModal
        isOpen={isOpen}
        onClose={handleClose}
        title={t("apiToken.created.title")}
        primaryActionLabel={t("apiToken.created.done")}
        onPrimaryAction={handleClose}
        // A stray click must not lose a value that is never shown again.
        isDismissible={false}
      >
        <Stack gap={4}>
          <Notice tone="warning">{t("apiToken.created.description")}</Notice>
          <CopyField
            label={t("apiToken.created.label")}
            copyLabel={t("apiToken.created.copy")}
            value={token}
          />
        </Stack>
      </AppModal>
    );
  }

  const isMissing =
    !formData.name.trim() || (isSelected && formData.agentIds.length === 0);

  return (
    <AppModal
      isOpen={isOpen}
      onClose={handleClose}
      title={t("apiToken.create.title")}
      primaryActionLabel={t("apiToken.create.submit")}
      submitOnEnter
      onPrimaryAction={handleCreate}
      isPrimaryLoading={createToken.isPending}
      isPrimaryDisabled={isMissing}
      // The answer carries the only copy of the token: it must land here.
      isLocked={createToken.isPending}
      scrollBehavior="inside"
    >
      <Stack gap={5}>
        <FormField
          label={t("apiToken.create.name")}
          placeholder={t("apiToken.create.namePlaceholder")}
          maxLength={60}
          autoFocus
          value={formData.name}
          onChange={(value) => setField("name", value)}
          error={
            errors.name ? t("apiToken.create.errors.nameRequired") : undefined
          }
        />

        <Stack gap={2}>
          <Text textStyle="label">{t("apiToken.create.access")}</Text>
          <SegmentedControl
            isFitted
            ariaLabel={t("apiToken.create.access")}
            value={formData.agentAccess}
            onChange={(value) => setField("agentAccess", value)}
            options={accessOptions}
          />
          <Text textStyle="caption" color="text.muted">
            {t(`apiToken.accessHelper.${formData.agentAccess}`)}
          </Text>
        </Stack>

        {isSelected && (
          <Stack gap={3} role="group" aria-label={t("apiToken.create.agents")}>
            <Text textStyle="label">{t("apiToken.create.agents")}</Text>
            {agents.length === 0 ? (
              <Notice tone="info">{t("apiToken.create.noAgents")}</Notice>
            ) : (
              agents.map((agent) => (
                <CheckboxField
                  key={agent.id}
                  label={
                    <Flex as="span" align="center" gap="2">
                      <AgentAvatar color={agent.color} size={20} />
                      {agent.name}
                    </Flex>
                  }
                  checked={formData.agentIds.includes(agent.id)}
                  onChange={(isOn) =>
                    setField(
                      "agentIds",
                      toggle(formData.agentIds, agent.id, isOn),
                    )
                  }
                />
              ))
            )}
            {errors.agentIds && agents.length > 0 && (
              <FieldError>
                {t("apiToken.create.errors.agentRequired")}
              </FieldError>
            )}
          </Stack>
        )}
      </Stack>
    </AppModal>
  );
}
