import { Box, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { AGENT_COLOR_COUNT } from "@pingo/shared-types";
import { FormField } from "@/shared/components/forms/FormField";
import { SwitchRow } from "@/shared/components/forms/SwitchRow";
import { AgentAvatar } from "@/shared/components/ui/AgentAvatar";
import { CopyField } from "@/shared/components/ui/CopyField";
import { Notice } from "@/shared/components/ui/Notice";
import { agentColorToken } from "@/shared/utils/agentColors";
import { agentMcpUrl } from "@/shared/utils/apiUrl";
import { formatShortDate } from "@/shared/utils/date";
import type { Agent } from "@/modules/ai-actions/domain/entities/Agent";
import type {
  AgentForm,
  AgentFormErrors,
  SetAgentField,
} from "@/modules/ai-actions/presentation/utils/agentForm";

const COLORS = Array.from({ length: AGENT_COLOR_COUNT }, (_, index) => index);

interface AgentDataFieldsProps {
  /** The agent being edited; null while a new one is made. */
  agent: Agent | null;
  formData: AgentForm;
  errors: AgentFormErrors;
  setField: SetAgentField;
}

/** "Dados": who the agent is, the URL it connects at, where what wakes it
 *  goes, and whether it is on. */
export function AgentDataFields({
  agent,
  formData,
  errors,
  setField,
}: AgentDataFieldsProps) {
  const { t } = useTranslation("aiActions");

  return (
    <Stack gap={5}>
      <Flex align="center" gap="3">
        <AgentAvatar color={formData.color} size={44} />
        <Box minW={0}>
          <Text fontSize="sm" fontWeight="semibold" truncate>
            {formData.name.trim() || t("agent.newName")}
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
                formData.color === color ? "border.brand" : "transparent"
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
          errors.responseWebhookUrl ? t("agent.errors.webhook") : undefined
        }
        helperText={t("agent.webhookHelp")}
      />

      <SwitchRow
        isFlush
        label={t("agent.active")}
        hint={t(formData.active ? "agent.activeOn" : "agent.activeOff")}
        checked={formData.active}
        onChange={(checked) => setField("active", checked)}
      />
    </Stack>
  );
}
