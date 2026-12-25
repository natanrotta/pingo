import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { type Scope, ScopeField } from "@/shared/components/forms/ScopeField";
import { pipelineOptions } from "@/shared/utils/pipelineOptions";
import { usePipelineGroups } from "@/modules/pipeline";

interface PipelinesFieldProps {
  scope: Scope;
  onScopeChange: (scope: Scope) => void;
  value: string[];
  onChange: (value: string[]) => void;
  error?: string;
}

/** Which pipelines the events of a deal come from: all, or the chosen ones. */
export function PipelinesField(props: PipelinesFieldProps) {
  const { t } = useTranslation("webhooks");
  const { data: groups, isError } = usePipelineGroups();
  const options = useMemo(() => groups && pipelineOptions(groups), [groups]);

  return (
    <ScopeField
      label={t("form.pipelines")}
      allLabel={t("form.scope.all")}
      selectedLabel={t("form.scope.selected")}
      options={options}
      isError={isError && !groups}
      loadError={t("form.pipelinesError")}
      deletedNotice={t("form.deletedPipeline")}
      {...props}
    />
  );
}
