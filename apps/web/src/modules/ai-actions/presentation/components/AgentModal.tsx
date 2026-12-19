import { useCallback, useEffect, useState } from "react";
import { Box, Button, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { AGENT_COLOR_COUNT } from "@pingo/shared-types";
import { Switch } from "@/components/ui/switch";
import { FormField } from "@/shared/components/forms/FormField";
import { FiTrash2 } from "@/shared/components/icons";
import { AgentAvatar } from "@/shared/components/ui/AgentAvatar";
import { AppModal } from "@/shared/components/ui/AppModal";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { CopyField } from "@/shared/components/ui/CopyField";
import { Notice } from "@/shared/components/ui/Notice";
import { PageTabs } from "@/shared/components/ui/PageTabs";
import { useFormState } from "@/shared/hooks/useFormState";
import { useNotify } from "@/shared/hooks/useNotify";
import { agentColorToken } from "@/shared/utils/agentColors";
import { agentMcpUrl } from "@/shared/utils/apiUrl";
import { formatShortDate } from "@/shared/utils/date";
import type {
  Agent,
  SavedAgent,
} from "@/modules/ai-actions/domain/entities/Agent";
import { AgentPolicyEditor } from "@/modules/ai-actions/presentation/components/AgentPolicyEditor";
import {
  useCreateAgent,
  useDeleteAgent,
  useUpdateAgent,
} from "@/modules/ai-actions/presentation/hooks/useAgents";
import {
  agentToForm,
  agentValidators,
  buildCreateAgentInput,
  buildUpdateAgentInput,
  INITIAL_AGENT_FORM,
  type AgentForm,
} from "@/modules/ai-actions/presentation/utils/agentForm";

type AgentModalTab = "data" | "policy";

const COLORS = Array.from({ length: AGENT_COLOR_COUNT }, (_, index) => index);

interface AgentModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The agent to edit; null makes a new one. */
  agent: Agent | null;
}

/**
 * An agent: who it is (name, colour, on or off, the URL it connects at, where
 * the answer of an approval goes) and what it may do without a person. A new
 * webhook has its secret shown here once.
 */
export function AgentModal({ isOpen, onClose, agent }: AgentModalProps) {
  const { t } = useTranslation("aiActions");
  const { showSuccess } = useNotify();
  const createAgent = useCreateAgent();
  const updateAgent = useUpdateAgent();
  const deleteAgent = useDeleteAgent();
  const { formData, errors, setField, validate, reset } =
    useFormState<AgentForm>(INITIAL_AGENT_FORM, agentValidators);
  const [tab, setTab] = useState<AgentModalTab>("data");
  const [secret, setSecret] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Each opening starts from the agent as it is saved.
  useEffect(() => {
    if (!isOpen) return;
    reset(agent ? agentToForm(agent) : INITIAL_AGENT_FORM);
    setTab("data");
    setSecret(null);
  }, [isOpen, agent, reset]);

  const isSaving = createAgent.isPending || updateAgent.isPending;

  const handleSaved = ({ responseWebhookSecret }: SavedAgent) => {
    showSuccess(t(agent ? "agent.saved" : "agent.created"));
    createAgent.reset();
    updateAgent.reset();
    if (responseWebhookSecret) setSecret(responseWebhookSecret);
    else onClose();
  };

  const handleSave = () => {
    if (!validate()) {
      setTab("data");
      return;
    }
    if (!agent) {
      createAgent.mutate(buildCreateAgentInput(formData), {
        onSuccess: handleSaved,
      });
      return;
    }
    const input = buildUpdateAgentInput(agent, formData);
    if (Object.keys(input).length === 0) {
      onClose();
      return;
    }
    updateAgent.mutate({ id: agent.id, input }, { onSuccess: handleSaved });
  };

  const closeDelete = useCallback(() => setIsDeleting(false), []);
  const confirmDelete = () => {
    if (!agent) return;
    deleteAgent.mutate(agent.id, {
      onSuccess: () => {
        setIsDeleting(false);
        showSuccess(t("agent.deleted"));
        onClose();
      },
    });
  };

  if (secret !== null) {
    return (
      <AppModal
        isOpen={isOpen}
        onClose={onClose}
        title={t("agent.secret.title")}
        primaryActionLabel={t("agent.secret.done")}
        onPrimaryAction={onClose}
        // A stray click must not lose a value that is never shown again.
        isDismissible={false}
      >
        <Stack gap={4}>
          <Notice tone="warning">{t("agent.secret.description")}</Notice>
          <CopyField
            label={t("agent.secret.label")}
            copyLabel={t("agent.secret.copy")}
            value={secret}
          />
        </Stack>
      </AppModal>
    );
  }

  const name = formData.name.trim() || t("agent.newName");

  return (
    <>
      <AppModal
        isOpen={isOpen}
        onClose={onClose}
        title={t(agent ? "agent.editTitle" : "agent.newTitle")}
        size="lg"
        primaryActionLabel={t("agent.save")}
        submitOnEnter
        onPrimaryAction={handleSave}
        isPrimaryLoading={isSaving}
        isPrimaryDisabled={!formData.name.trim()}
        // The answer may carry the only copy of the secret: it must land here.
        isLocked={isSaving}
        scrollBehavior="inside"
        isBodyFlush
        isTabbed
        footerLeft={
          agent ? (
            <Button
              variant={"dangerOutline" as "outline"}
              disabled={isSaving}
              onClick={() => setIsDeleting(true)}
            >
              <Icon boxSize={3.5}>
                <FiTrash2 />
              </Icon>
              {t("agent.delete")}
            </Button>
          ) : undefined
        }
      >
        <PageTabs
          items={[
            { value: "data", label: t("agent.tabs.data") },
            { value: "policy", label: t("agent.tabs.policy") },
          ]}
          value={tab}
          onChange={(value) => setTab(value as AgentModalTab)}
          ariaLabel={t("agent.tabs.label")}
          px="5"
        >
          <Box px="5" py="4">
            {tab === "data" ? (
              <Stack gap={5}>
                <Flex align="center" gap="3">
                  <AgentAvatar color={formData.color} size={44} />
                  <Box minW={0}>
                    <Text fontSize="sm" fontWeight="semibold" truncate>
                      {name}
                    </Text>
                    <Text fontSize="xs" color="text.muted">
                      {agent
                        ? t(`agent.origin.${agent.source}`, {
                            date: formatShortDate(agent.createdAt),
                          })
                        : t("agent.notSaved")}
                    </Text>
                  </Box>
                </Flex>

                <FormField
                  label={t("agent.name")}
                  placeholder={t("agent.namePlaceholder")}
                  maxLength={60}
                  autoFocus={!agent}
                  value={formData.name}
                  onChange={(value) => setField("name", value)}
                  error={errors.name ? t("agent.errors.name") : undefined}
                />

                <Stack gap={2}>
                  <Text textStyle="label">{t("agent.color")}</Text>
                  <Flex role="radiogroup" aria-label={t("agent.color")} gap="2">
                    {COLORS.map((color) => (
                      <Box
                        as="button"
                        key={color}
                        // @ts-expect-error a native button attribute on a Box
                        type="button"
                        role="radio"
                        aria-checked={formData.color === color}
                        aria-label={t(`agent.colors.${color}`)}
                        title={t(`agent.colors.${color}`)}
                        boxSize="7"
                        borderRadius="full"
                        cursor="pointer"
                        bg={agentColorToken(color)}
                        outline="2px solid"
                        outlineOffset="2px"
                        outlineColor={
                          formData.color === color
                            ? "border.brand"
                            : "transparent"
                        }
                        _focusVisible={{ outlineColor: "border.focus" }}
                        onClick={() => setField("color", color)}
                      />
                    ))}
                  </Flex>
                </Stack>

                {agent ? (
                  <Stack gap={1.5}>
                    <CopyField
                      label={t("agent.url")}
                      copyLabel={t("agent.copyUrl")}
                      value={agentMcpUrl(agent.key)}
                    />
                    <Text fontSize="xs" color="text.muted">
                      {t("agent.urlHelp")}
                    </Text>
                  </Stack>
                ) : (
                  <Notice tone="info">{t("agent.urlAfterSave")}</Notice>
                )}

                <FormField
                  label={t("agent.webhook")}
                  placeholder="https://"
                  type="url"
                  inputMode="url"
                  value={formData.responseWebhookUrl}
                  onChange={(value) => setField("responseWebhookUrl", value)}
                  error={
                    errors.responseWebhookUrl
                      ? t("agent.errors.webhook")
                      : undefined
                  }
                  helperText={t("agent.webhookHelp")}
                />

                <Flex align="center" justify="space-between" gap="4">
                  <Box minW={0}>
                    <Text fontSize="sm" fontWeight="medium">
                      {t("agent.active")}
                    </Text>
                    <Text fontSize="xs" color="text.muted">
                      {t(
                        formData.active ? "agent.activeOn" : "agent.activeOff",
                      )}
                    </Text>
                  </Box>
                  <Switch
                    checked={formData.active}
                    onCheckedChange={({ checked }) =>
                      setField("active", checked)
                    }
                    inputProps={{ "aria-label": t("agent.active") }}
                  />
                </Flex>
              </Stack>
            ) : (
              <AgentPolicyEditor
                policy={formData.policy}
                onChange={(kind, mode) =>
                  setField("policy", { ...formData.policy, [kind]: mode })
                }
              />
            )}
          </Box>
        </PageTabs>
      </AppModal>

      <ConfirmDialog
        isOpen={isDeleting}
        onClose={closeDelete}
        onConfirm={confirmDelete}
        title={t("agent.deleteConfirm.title")}
        description={t("agent.deleteConfirm.description", {
          name: agent?.name ?? "",
        })}
        confirmLabel={t("agent.deleteConfirm.confirm")}
        isLoading={deleteAgent.isPending}
        isDanger
      />
    </>
  );
}
