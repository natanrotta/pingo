import { memo } from "react";
import { Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { EmailMissingVariableDTO } from "@pingo/shared-types";
import { variableKey } from "@/modules/email-marketing/presentation/utils/emailVariables";

interface EmailMissingVariablesProps {
  missing: EmailMissingVariableDTO[];
}

/** Before a campaign goes out: how many of its contacts have nothing for a
 *  variable of the template, and what they get in its place. */
export const EmailMissingVariables = memo(function EmailMissingVariables({
  missing,
}: EmailMissingVariablesProps) {
  const { t } = useTranslation("emailMarketing");
  if (missing.length === 0) return null;
  return (
    <Stack
      as="ul"
      gap="1"
      px="3.5"
      py="2.5"
      borderRadius="lg"
      bg="status.warning.bg"
      color="status.warning.fg"
      data-cy="email-missing-variables"
    >
      {missing.map(({ variable, count, hasFallback }) => (
        <Text as="li" key={variable} fontSize="xs" listStyleType="none">
          {t(
            hasFallback
              ? "variables.missing.fallback"
              : "variables.missing.blank",
            {
              count,
              name: t(`variables.names.${variableKey(variable)}`),
            },
          )}
        </Text>
      ))}
    </Stack>
  );
});
