import { useState } from "react";
import { Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { AssigneeDTO } from "@pingo/shared-types";
import {
  useSetWebhookAssignee,
  useWebhookAssignees,
} from "@/modules/pipeline/application/query/usePipelineWebhooks";
import type {
  PipelineWebhook,
  WebhookAssigneeTarget,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { FiAlertTriangle, FiCheck } from "@/shared/components/icons";
import { AssigneeAvatar } from "@/shared/components/ui/AssigneeAvatar";
import { useNotify } from "@/shared/hooks/useNotify";
import { PickerField, PickerOption } from "./PickerField";

interface WebhookAssigneeFieldProps {
  webhook: PipelineWebhook;
  /** Only an ADMIN chooses; the others see who it is. */
  canChoose: boolean;
}

const isSame = (one: AssigneeDTO | null, other: AssigneeDTO | null): boolean =>
  one?.type === other?.type && one?.id === other?.id;

const targetOf = (assignee: AssigneeDTO | null): WebhookAssigneeTarget => {
  if (!assignee) return null;
  return assignee.type === "agent"
    ? { type: "agent", agentId: assignee.id }
    : { type: "user", userId: assignee.id };
};

/** Who gets each lead, and its deal when the webhook makes one: an agent, a member or nobody, saved as
 *  soon as it is chosen. Says so when the one chosen can no longer get it. */
export function WebhookAssigneeField({
  webhook,
  canChoose,
}: WebhookAssigneeFieldProps) {
  const { t } = useTranslation("pipeline");
  const { showSuccess } = useNotify();
  const [isOpen, setIsOpen] = useState(false);
  const choices = useWebhookAssignees(canChoose);
  const save = useSetWebhookAssignee(webhook.pipelineId);
  const { assignee } = webhook;

  const choose = (next: AssigneeDTO | null) => {
    setIsOpen(false);
    if (isSame(next, assignee)) return;
    save.mutate(
      { id: webhook.id, assignee: targetOf(next) },
      { onSuccess: () => showSuccess(t("webhooks.assignee.saved")) },
    );
  };

  const who = (value: AssigneeDTO | null) => (
    <>
      <AssigneeAvatar assignee={value} size={24} />
      <Text
        flex="1"
        fontSize="sm"
        fontWeight="medium"
        color="text.primary"
        truncate
      >
        {value?.name ?? t("webhooks.assignee.nobody")}
      </Text>
    </>
  );

  return (
    <Stack gap="1.5" data-cy="pipeline-webhook-assignee">
      {canChoose ? (
        <PickerField
          label={t("webhooks.assignee.label")}
          open={isOpen}
          onOpenChange={setIsOpen}
          value={who(assignee)}
          data-cy="pipeline-webhook-assignee-field"
        >
          <Stack
            role="listbox"
            aria-label={t("webhooks.assignee.label")}
            gap="0.5"
            p="1.5"
            maxH="280px"
            overflowY="auto"
          >
            {[null, ...(choices.data ?? [])].map((choice) => (
              <PickerOption
                key={choice ? `${choice.type}:${choice.id}` : "nobody"}
                isSelected={isSame(choice, assignee)}
                isDisabled={save.isPending}
                onSelect={() => choose(choice)}
              >
                {who(choice)}
                {isSame(choice, assignee) ? <FiCheck aria-hidden /> : null}
              </PickerOption>
            ))}
            {choices.isError ? (
              <Text px="3" py="1.5" fontSize="xs" color="status.error.fg">
                {t("webhooks.assignee.failed")}
              </Text>
            ) : null}
          </Stack>
        </PickerField>
      ) : (
        <>
          <Text fontSize="sm" fontWeight="medium" color="text.secondary">
            {t("webhooks.assignee.label")}
          </Text>
          <Flex align="center" gap="2.5">
            {who(assignee)}
          </Flex>
        </>
      )}
      {webhook.isAssigneeAvailable ? (
        <Text fontSize="xs" color="text.muted">
          {t(
            webhook.mode === "CONTACT"
              ? "webhooks.assignee.contactHint"
              : "webhooks.assignee.hint",
          )}
        </Text>
      ) : (
        <Flex
          role="alert"
          align="flex-start"
          gap="1.5"
          fontSize="xs"
          color="status.error.fg"
        >
          <Icon boxSize="3.5" mt="0.5" aria-hidden>
            <FiAlertTriangle />
          </Icon>
          {t("webhooks.assignee.unavailable")}
        </Flex>
      )}
    </Stack>
  );
}
