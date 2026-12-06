import { Box, Flex, SimpleGrid, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Panel } from "@/shared/components/ui/Panel";
import type { EmailCampaignMetrics } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import {
  formatRate,
  problemsOf,
} from "@/modules/email-marketing/presentation/utils/campaignMetrics";

interface StepProps {
  label: string;
  value: number;
  detail: string;
  extra?: string;
}

function Step({ label, value, detail, extra }: StepProps) {
  return (
    <Flex
      direction="column"
      gap="0.5"
      p="3.5"
      borderWidth="1px"
      borderColor="border.subtle"
      borderRadius="lg"
      minW={0}
    >
      <Text fontSize="xs" color="text.muted">
        {label}
      </Text>
      <Text fontSize="2xl" fontWeight="600" fontVariantNumeric="tabular-nums">
        {value}
      </Text>
      <Text fontSize="xs" color="text.secondary" truncate>
        {detail}
      </Text>
      {extra ? (
        <Text fontSize="xs" color="text.muted" truncate>
          {extra}
        </Text>
      ) : null}
    </Flex>
  );
}

/** Resultados: sent → delivered → opened → clicked, each with its rate, and
 *  the problems as a share of what was sent. */
export function EmailCampaignFunnel({
  metrics,
  isLive,
}: {
  metrics: EmailCampaignMetrics;
  isLive: boolean;
}) {
  const { t } = useTranslation("emailMarketing");
  const { rates } = metrics;

  return (
    <Panel
      title={t("detail.metrics.title")}
      actions={
        isLive ? (
          <Text fontSize="xs" color="text.muted">
            {t("detail.metrics.live")}
          </Text>
        ) : null
      }
    >
      <Flex direction="column" gap="5" px="5" py="5">
        <SimpleGrid columns={{ base: 2, md: 4 }} gap="3" data-cy="email-funnel">
          <Step
            label={t("detail.metrics.sent")}
            value={metrics.sent}
            detail={t("detail.metrics.ofAudience", { count: metrics.audience })}
          />
          <Step
            label={t("detail.metrics.delivered")}
            value={metrics.delivered}
            detail={t("detail.metrics.ofSent", { rate: formatRate(rates.delivered) })}
          />
          <Step
            label={t("detail.metrics.opened")}
            value={metrics.opened}
            detail={t("detail.metrics.ofDelivered", { rate: formatRate(rates.opened) })}
          />
          <Step
            label={t("detail.metrics.clicked")}
            value={metrics.clicked}
            detail={t("detail.metrics.ofDelivered", { rate: formatRate(rates.clicked) })}
            extra={t("detail.metrics.ofOpened", {
              rate: formatRate(rates.clickedOfOpened),
            })}
          />
        </SimpleGrid>

        <Box>
          <Text as="h3" textStyle="sectionTitle" color="text.primary" mb="2">
            {t("detail.metrics.problemsTitle")}
          </Text>
          <SimpleGrid columns={{ base: 2, md: 5 }} gap="3" data-cy="email-problems">
            {problemsOf(metrics).map((problem) => (
              <Flex key={problem.key} direction="column" minW={0}>
                <Text fontSize="xs" color="text.muted" truncate>
                  {t(`detail.metrics.problems.${problem.key}`)}
                </Text>
                <Text fontSize="lg" fontWeight="600" fontVariantNumeric="tabular-nums">
                  {problem.count}
                </Text>
                <Text fontSize="xs" color="text.secondary">
                  {t("detail.metrics.problemShare", { rate: formatRate(problem.rate) })}
                </Text>
              </Flex>
            ))}
          </SimpleGrid>
        </Box>
      </Flex>
    </Panel>
  );
}
