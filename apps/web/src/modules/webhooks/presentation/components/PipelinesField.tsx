import { useMemo } from "react";
import { Skeleton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { CheckboxField } from "@/shared/components/forms/CheckboxField";
import { Notice } from "@/shared/components/ui/Notice";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { usePipelineGroups } from "@/modules/pipeline";
import type { WebhookForm } from "@/modules/webhooks/presentation/utils/webhookForm";

interface PipelinesFieldProps {
  scope: WebhookForm["scope"];
  onScopeChange: (scope: WebhookForm["scope"]) => void;
  value: string[];
  onChange: (value: string[]) => void;
  error?: string;
}

/** Which pipelines the events of a deal come from: all, or the chosen ones. */
export function PipelinesField({
  scope,
  onScopeChange,
  value,
  onChange,
  error,
}: PipelinesFieldProps) {
  const { t } = useTranslation("webhooks");
  const groupsQuery = usePipelineGroups();
  const pipelines = useMemo(
    () =>
      (groupsQuery.data ?? []).flatMap((group) =>
        group.pipelines.map(({ id, name }) => ({
          id,
          label: `${group.name} · ${name}`,
        })),
      ),
    [groupsQuery.data],
  );

  const known = value.filter((id) => pipelines.some((item) => item.id === id));

  return (
    <Stack gap="3" role="group" aria-label={t("form.pipelines")}>
      <Text textStyle="label">{t("form.pipelines")}</Text>
      <SegmentedControl<WebhookForm["scope"]>
        isFitted
        ariaLabel={t("form.pipelines")}
        value={scope}
        onChange={onScopeChange}
        options={[
          { value: "all", label: t("form.scope.all") },
          { value: "selected", label: t("form.scope.selected") },
        ]}
      />
      {scope === "all" ? null : groupsQuery.isPending ? (
        <Skeleton h="16" />
      ) : groupsQuery.isError ? (
        <Notice tone="error">{t("form.pipelinesError")}</Notice>
      ) : (
        <>
          {known.length < value.length ? (
            <Notice>{t("form.deletedPipeline")}</Notice>
          ) : null}
          {pipelines.map(({ id, label }) => (
            <CheckboxField
              key={id}
              label={label}
              checked={value.includes(id)}
              // What was deleted leaves with the first change.
              onChange={(isOn) =>
                onChange(
                  isOn ? [...known, id] : known.filter((item) => item !== id),
                )
              }
            />
          ))}
        </>
      )}
      {error ? (
        <Text role="alert" fontSize="xs" color="status.error.fg">
          {error}
        </Text>
      ) : null}
    </Stack>
  );
}
