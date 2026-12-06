import { memo } from "react";
import { Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { ProgressBar } from "@/shared/components/ui/ProgressBar";
import { useEmailQuota } from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";
import { formatSchedule } from "@/modules/email-marketing/presentation/utils/scheduleInput";

/** "Cota de hoje N/100": the e-mails the campaigns sent in the UTC day, and
 *  when the count starts again (21:00 in Brasília). */
export const EmailQuotaHeader = memo(function EmailQuotaHeader() {
  const { t } = useTranslation("emailMarketing");
  const { data: quota } = useEmailQuota();
  if (!quota || !quota.connected) return null;
  const used = quota.dailyLimit - quota.remaining;
  return (
    <Flex direction="column" gap="1" minW="180px" data-cy="email-quota">
      <Flex align="baseline" justify="space-between" gap="3">
        <Text fontSize="sm" fontWeight="600" color="text.primary">
          {t("quota.today", { sent: quota.sentToday, limit: quota.dailyLimit })}
        </Text>
        <Text fontSize="xs" color="text.muted">
          {t("quota.resets", { time: formatSchedule(quota.resetsAt).time })}
        </Text>
      </Flex>
      <ProgressBar
        value={quota.dailyLimit === 0 ? 1 : used / quota.dailyLimit}
        ariaLabel={t("quota.label")}
      />
    </Flex>
  );
});
