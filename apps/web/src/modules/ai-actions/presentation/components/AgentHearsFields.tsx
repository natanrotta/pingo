import { useContext, useMemo } from "react";
import { Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { AGENT_EVENT_TYPES, readableEventTypes } from "@pingo/shared-types";
import { FeatureContext } from "@/core/access/FeatureContext";
import { EventTypesField } from "@/shared/components/forms/EventTypesField";
import { SwitchRow } from "@/shared/components/forms/SwitchRow";
import { Notice } from "@/shared/components/ui/Notice";
import type {
  AgentEventType,
  AgentHears,
} from "@/modules/ai-actions/domain/entities/Agent";
import { AgentReachFields } from "@/modules/ai-actions/presentation/components/AgentReachFields";
import type {
  AgentForm,
  AgentFormErrors,
  SetAgentField,
} from "@/modules/ai-actions/presentation/utils/agentForm";

interface AgentHearsFieldsProps {
  formData: AgentForm;
  errors: AgentFormErrors;
  setField: SetAgentField;
}

/** "O que ele ouve": which events wake the agent, whether also those of what
 *  is with nobody, and when a delivery is over. */
export function AgentHearsFields({
  formData,
  errors,
  setField,
}: AgentHearsFieldsProps) {
  const { t } = useTranslation("aiActions");
  const features = useContext(FeatureContext);
  const options = useMemo(() => {
    const readable = new Set<string>(readableEventTypes(features, true));
    return AGENT_EVENT_TYPES.filter((type) => readable.has(type));
  }, [features]);
  const heard = AGENT_EVENT_TYPES.filter((type) => formData.hears[type]);

  const handleHeard = (types: AgentEventType[]) =>
    setField(
      "hears",
      Object.fromEntries(
        AGENT_EVENT_TYPES.map((type) => [type, types.includes(type)]),
      ) as AgentHears,
    );

  return (
    <Stack gap="6" data-cy="agent-hears">
      <Text fontSize="sm" color="text.secondary">
        {t("agent.hears.description")}
      </Text>
      <EventTypesField
        options={options}
        labels={{ "action.decided": t("agent.hears.decision") }}
        value={heard}
        onChange={handleHeard}
      />
      {formData.hears["chats.waiting"] ? (
        <Notice tone="info">{t("agent.hears.waitingNote")}</Notice>
      ) : null}
      <Stack gap="4">
        <SwitchRow
          isFlush
          label={t("agent.hears.unassigned")}
          hint={t("agent.hears.unassignedHint")}
          checked={formData.unassigned}
          onChange={(checked) => setField("unassigned", checked)}
        />
        {formData.unassigned ? (
          <AgentReachFields
            formData={formData}
            errors={errors}
            setField={setField}
          />
        ) : null}
      </Stack>
      {formData.responseWebhookUrl.trim() ? (
        <SwitchRow
          isFlush
          label={t("agent.hears.confirmsDone")}
          hint={t("agent.hears.confirmsDoneHint")}
          checked={formData.confirmsDone}
          onChange={(checked) => setField("confirmsDone", checked)}
        />
      ) : (
        <Notice tone="info">{t("agent.hears.pull")}</Notice>
      )}
    </Stack>
  );
}
