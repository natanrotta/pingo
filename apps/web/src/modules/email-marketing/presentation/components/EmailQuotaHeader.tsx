import { memo } from "react";
import { Box, Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { ProgressBar } from "@/shared/components/ui/ProgressBar";
import { useEmailQuota } from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";
import { formatSchedule } from "@/modules/email-marketing/presentation/utils/scheduleInput";

/** "Cota de hoje ▬▬ 37/100" in the page's header: the e-mails the campaigns
 *  sent in the UTC day (it starts again at 21:00 in Brasília). */
export const EmailQuotaHeader = memo(function EmailQuotaHeader() {
  const { t } = useTranslation("emailMarketing");
  const { data: quota } = useEmailQuota();
  if (!quota || !quota.connected) return null;
  const used = quota.dailyLimit - quota.remaining;
  return (
    <Flex
      align="center"
      gap="3"
      h="9"
      px="3"
      borderWidth="1px"
      borderColor="border.subtle"
      borderRadius="md"
      bg="bg.surface"
      title={t("quota.resets", { time: formatSchedule(quota.resetsAt).time })}
      data-cy="email-quota"
    >
      <Text fontSize="sm" color="text.muted" whiteSpace="nowrap">
        {t("quota.label")}
      </Text>
      <Box w="72px">
        <ProgressBar
          value={quota.dailyLimit === 0 ? 1 : used / quota.dailyLimit}
          ariaLabel={t("quota.label")}
          tone="success"
        />
      </Box>
      <Text fontSize="sm" fontWeight="600" fontVariantNumeric="tabular-nums" whiteSpace="nowrap">
        {t("quota.value", { sent: quota.sentToday, limit: quota.dailyLimit })}
      </Text>
    </Flex>
  );
});
