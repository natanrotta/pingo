import { memo } from "react";
import { Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import type {
  EmailCampaign,
  EmailQuota,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";
import {
  CAMPAIGN_TONES,
  campaignSubtitle,
} from "@/modules/email-marketing/presentation/utils/campaignDisplay";

/** The campaign's status pill and, under it, when it starts, that it waits
 *  for the quota, or why it is paused. */
export const EmailCampaignStatus = memo(function EmailCampaignStatus({
  campaign,
  quota,
}: {
  campaign: Pick<EmailCampaign, "status" | "scheduledAt" | "pausedReason">;
  quota: EmailQuota | undefined;
}) {
  const { t } = useTranslation("emailMarketing");
  const subtitle = campaignSubtitle(campaign, quota);
  return (
    <Flex direction="column" align="flex-start" gap="0.5" minW={0}>
      <StatusBadge
        status={CAMPAIGN_TONES[campaign.status]}
        label={t(`campaigns.status.${campaign.status}`)}
        isPending={campaign.status === "SENDING"}
      />
      {subtitle ? (
        <Text fontSize="xs" color="text.muted" truncate maxW="full">
          {t(subtitle.key, subtitle.values)}
        </Text>
      ) : null}
    </Flex>
  );
});
