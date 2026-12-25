import { type ReactNode, useEffect, useRef } from "react";
import { chakra, Flex, Grid, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  type CustomFieldTemplate,
  displayValue,
} from "@/modules/custom-fields";
import { findCustomField } from "@/modules/pipeline/presentation/utils/webhookFields";
import type { PipelineWebhookTestResult } from "@/modules/pipeline/domain/entities/Pipeline";
import { FiAlertTriangle, FiCheckCircle, FiX } from "@/shared/components/icons";

interface WebhookTestPanelProps {
  result: PipelineWebhookTestResult;
  /** Undefined while they load. */
  templates: CustomFieldTemplate[] | undefined;
  onDismiss: () => void;
}

/** What the example request would make, simulated: the contact (new or
 *  reused), the deal's place and the keys left out, or why it is refused. */
export function WebhookTestPanel({
  result,
  templates,
  onDismiss,
}: WebhookTestPanelProps) {
  const { t } = useTranslation("pipeline");
  const isRefused = result.error !== null;
  const tone = isRefused ? "error" : "success";
  const ref = useRef<HTMLDivElement>(null);
  // "Enviar teste" sits in the footer, under a detail that may be scrolled:
  // each new result is brought into view.
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [result]);
  const contact = [
    result.contact.name ?? t("webhooks.test.noName"),
    result.contact.phone,
    result.contact.email,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Stack
      ref={ref}
      role="status"
      gap="2.5"
      p="3"
      borderRadius="lg"
      borderWidth="1px"
      borderColor={`status.${tone}.border`}
      bg={`status.${tone}.bg`}
      data-cy="pipeline-webhook-test-result"
    >
      <Flex align="flex-start" gap="2.5">
        <Icon boxSize="4" mt="0.5" color={`status.${tone}.fg`} aria-hidden>
          {isRefused ? <FiAlertTriangle /> : <FiCheckCircle />}
        </Icon>
        <Stack gap="0.5" flex="1" minW={0}>
          <Text fontSize="sm" fontWeight="semibold" color="text.primary">
            {isRefused ? t("webhooks.test.failed") : t("webhooks.test.title")}
          </Text>
          <Text fontSize="xs" color="text.secondary">
            {isRefused
              ? t(`webhooks.test.errors.${result.error}`, {
                  defaultValue: t("webhooks.test.errors.fallback", {
                    code: result.error,
                  }),
                })
              : t("webhooks.test.subtitle")}
          </Text>
        </Stack>
        <chakra.button
          type="button"
          aria-label={t("webhooks.test.dismiss")}
          onClick={onDismiss}
          display="grid"
          placeItems="center"
          boxSize="6"
          borderRadius="sm"
          color="text.muted"
          _hover={{ bg: "bg.hover", color: "text.primary" }}
          _focusVisible={{ outline: "2px solid", outlineColor: "border.focus" }}
        >
          <Icon boxSize="3.5" aria-hidden>
            <FiX />
          </Icon>
        </chakra.button>
      </Flex>
      {isRefused ? null : (
        <Grid templateColumns="auto 1fr" columnGap="4" rowGap="1.5" ps="26px">
          <ResultRow label={t("webhooks.test.contact")}>
            <Text fontSize="xs" color="text.primary" wordBreak="break-word">
              {contact}
            </Text>
            <Text fontSize="xs" color="text.muted">
              {result.existingContactName
                ? t("webhooks.test.reused", {
                    name: result.existingContactName,
                  })
                : t("webhooks.test.created")}
            </Text>
          </ResultRow>
          {result.deal ? (
            <ResultRow label={t("webhooks.test.deal")}>
              <Text fontSize="xs" color="text.primary">
                {result.deal.pipelineName} › {result.deal.stageName}
              </Text>
            </ResultRow>
          ) : null}
          {result.customFields.length > 0 ? (
            <ResultRow label={t("webhooks.test.customFields")}>
              {result.customFields.map((line) => {
                const found = findCustomField(templates, line);
                const isFilled = line.outcome === "FILLED";
                return (
                  <Text
                    key={`${line.kind}-${line.fieldId}`}
                    fontSize="xs"
                    color={isFilled ? "text.primary" : "text.muted"}
                    wordBreak="break-word"
                    data-cy="pipeline-webhook-test-custom"
                  >
                    {found?.field.label ?? line.key} (
                    {t(`webhooks.records.${line.kind}`)}):{" "}
                    {isFilled && line.value !== null && found
                      ? displayValue(found.field, line.value)
                      : t(`webhooks.test.outcomes.${line.outcome}`)}
                  </Text>
                );
              })}
            </ResultRow>
          ) : null}
          {result.ignoredKeys.length > 0 ? (
            <ResultRow label={t("webhooks.test.ignored")}>
              <Text
                fontSize="xs"
                color="text.primary"
                textStyle="mono"
                wordBreak="break-word"
              >
                {result.ignoredKeys.join(", ")}
              </Text>
            </ResultRow>
          ) : null}
        </Grid>
      )}
    </Stack>
  );
}

function ResultRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <>
      <Text fontSize="xs" fontWeight="medium" color="text.secondary">
        {label}
      </Text>
      <Stack gap="0" minW={0}>
        {children}
      </Stack>
    </>
  );
}
