import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useFeature } from "@/core/access/FeatureContext";
import { ScopeField } from "@/shared/components/forms/ScopeField";
import { useAgentPipelines } from "@/modules/ai-actions/application/query/useAgentPipelines";
import type {
  AgentForm,
  AgentFormErrors,
  SetAgentField,
} from "@/modules/ai-actions/presentation/utils/agentForm";
import { useDevicesList } from "@/modules/devices";

interface AgentReachFieldsProps {
  formData: AgentForm;
  errors: AgentFormErrors;
  setField: SetAgentField;
}

/** Of which pipelines and devices the agent hears what is with nobody. */
export function AgentReachFields({
  formData,
  errors,
  setField,
}: AgentReachFieldsProps) {
  const { t } = useTranslation("aiActions");
  const hasPipelines = useFeature("PIPELINE");
  const pipelines = useAgentPipelines(hasPipelines);
  const devices = useDevicesList();
  const deviceOptions = useMemo(
    () => devices.data?.map(({ id, name }) => ({ id, label: name })),
    [devices.data],
  );

  return (
    <>
      {hasPipelines ? (
        <ScopeField
          label={t("agent.hears.pipelines")}
          allLabel={t("agent.hears.allPipelines")}
          selectedLabel={t("agent.hears.selected")}
          scope={formData.pipelineScope}
          onScopeChange={(value) => setField("pipelineScope", value)}
          options={pipelines.data}
          isError={pipelines.isError && !pipelines.data}
          loadError={t("agent.hears.pipelinesError")}
          deletedNotice={t("agent.hears.deletedPipeline")}
          value={formData.pipelineIds}
          onChange={(value) => setField("pipelineIds", value)}
          error={errors.pipelineIds ? t("agent.hears.noPipeline") : undefined}
        />
      ) : null}
      <ScopeField
        label={t("agent.hears.devices")}
        allLabel={t("agent.hears.allDevices")}
        selectedLabel={t("agent.hears.selectedDevices")}
        scope={formData.deviceScope}
        onScopeChange={(value) => setField("deviceScope", value)}
        options={deviceOptions}
        isError={devices.isError && !devices.data}
        loadError={t("agent.hears.devicesError")}
        deletedNotice={t("agent.hears.deletedDevice")}
        value={formData.deviceIds}
        onChange={(value) => setField("deviceIds", value)}
        error={errors.deviceIds ? t("agent.hears.noDevice") : undefined}
      />
    </>
  );
}
