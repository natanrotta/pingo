import { useCallback, useEffect, useState } from "react";
import { Box, Button, Icon, Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FiTrash2 } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { CopyField } from "@/shared/components/ui/CopyField";
import { Notice } from "@/shared/components/ui/Notice";
import { PageTabs } from "@/shared/components/ui/PageTabs";
import { useFormState } from "@/shared/hooks/useFormState";
import { useNotify } from "@/shared/hooks/useNotify";
import type {
  Agent,
  SavedAgent,
} from "@/modules/ai-actions/domain/entities/Agent";
import { AgentDataFields } from "@/modules/ai-actions/presentation/components/AgentDataFields";
import { AgentHearsFields } from "@/modules/ai-actions/presentation/components/AgentHearsFields";
import { AgentPolicyEditor } from "@/modules/ai-actions/presentation/components/AgentPolicyEditor";
import { AgentQueueTab } from "@/modules/ai-actions/presentation/components/AgentQueueTab";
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

type AgentModalTab = "data" | "policy" | "hears" | "queue";

interface AgentModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The agent to edit; null makes a new one. */
  agent: Agent | null;
}

/**
 * An agent: who it is, what it may do without a person, what wakes it and the
 * queue of what did. A new webhook has its secret shown here once.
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
      // The tab of the first thing to fix.
      const isDataValid = (["name", "responseWebhookUrl"] as const).every(
        (field) => !agentValidators[field]?.(formData[field], formData),
      );
      setTab(isDataValid ? "hears" : "data");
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
        isBodyFill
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
            { value: "hears", label: t("agent.tabs.hears") },
            ...(agent
              ? [{ value: "queue", label: t("agent.tabs.queue") }]
              : []),
          ]}
          value={tab}
          onChange={(value) => setTab(value as AgentModalTab)}
          ariaLabel={t("agent.tabs.label")}
          px="5"
          isFill
        >
          {tab === "policy" ? (
            <AgentPolicyEditor
              policy={formData.policy}
              onChange={(kind, mode) =>
                setField("policy", { ...formData.policy, [kind]: mode })
              }
            />
          ) : (
            <Box flex="1" minH="0" overflowY="auto">
              <Box px="5" py="4">
                {tab === "data" ? (
                  <AgentDataFields
                    agent={agent}
                    formData={formData}
                    errors={errors}
                    setField={setField}
                  />
                ) : tab === "hears" ? (
                  <AgentHearsFields
                    formData={formData}
                    errors={errors}
                    setField={setField}
                  />
                ) : agent ? (
                  <AgentQueueTab agent={agent} />
                ) : null}
              </Box>
            </Box>
          )}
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
