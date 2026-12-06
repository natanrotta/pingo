import { useState } from "react";
import { Button, Flex, SimpleGrid, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FiCalendar, FiPause, FiPlay, FiSend, FiX } from "@/shared/components/icons";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { InfoRow } from "@/shared/components/ui/InfoRow";
import { Panel } from "@/shared/components/ui/Panel";
import { ProgressBar } from "@/shared/components/ui/ProgressBar";
import { useNotify } from "@/shared/hooks/useNotify";
import type { EmailCampaignCommand } from "@/modules/email-marketing/domain/repositories/EmailCampaignRepository";
import type { EmailCampaignDetail as Detail } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { EmailAbComparison } from "@/modules/email-marketing/presentation/components/EmailAbComparison";
import { EmailCampaignFunnel } from "@/modules/email-marketing/presentation/components/EmailCampaignFunnel";
import { EmailCampaignStatus } from "@/modules/email-marketing/presentation/components/EmailCampaignStatus";
import { EmailRecipientsTable } from "@/modules/email-marketing/presentation/components/EmailRecipientsTable";
import { ScheduleDialog } from "@/modules/email-marketing/presentation/components/ScheduleDialog";
import { SplitAudienceDialog } from "@/modules/email-marketing/presentation/components/SplitAudienceDialog";
import {
  useEmailCampaignCommand,
  useEmailQuota,
  useScheduleEmailCampaign,
} from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";
import {
  sentCount,
  sentShare,
} from "@/modules/email-marketing/presentation/utils/campaignDisplay";
import { isCampaignLive } from "@/modules/email-marketing/presentation/utils/campaignMetrics";

/** The actions of each status, the main one first. */
const ACTIONS: Record<Detail["status"], (EmailCampaignCommand | "schedule")[]> = {
  DRAFT: ["start", "schedule", "cancel"],
  SCHEDULED: ["start", "schedule", "unschedule"],
  SENDING: ["pause", "cancel"],
  PAUSED: ["resume", "cancel"],
  COMPLETED: [],
  CANCELED: [],
};

const ICONS = {
  start: FiSend,
  schedule: FiCalendar,
  unschedule: FiX,
  pause: FiPause,
  resume: FiPlay,
  cancel: FiX,
} as const;

/** A campaign: its progress, how long the rest takes, its results (and its
 *  test's), what it sends, its actions, and its recipients. */
export function EmailCampaignDetail({ campaign }: { campaign: Detail }) {
  const { t } = useTranslation("emailMarketing");
  const { showSuccess } = useNotify();
  const { data: quota } = useEmailQuota();
  const command = useEmailCampaignCommand();
  const schedule = useScheduleEmailCampaign();
  const [isScheduling, setIsScheduling] = useState(false);
  const [isCanceling, setIsCanceling] = useState(false);
  const [isSplitting, setIsSplitting] = useState(false);

  const run = (action: EmailCampaignCommand) =>
    command.mutate(
      { id: campaign.id, command: action },
      {
        onSuccess: () => {
          setIsCanceling(false);
          showSuccess(t(`detail.done.${action}`));
        },
      },
    );

  const labelOf = (action: EmailCampaignCommand | "schedule") =>
    action === "start" && campaign.status === "SCHEDULED"
      ? t("detail.actions.sendNow")
      : action === "schedule" && campaign.status === "SCHEDULED"
        ? t("detail.reschedule")
        : action === "cancel" && campaign.status === "DRAFT"
          ? t("detail.actions.discard")
          : t(`detail.actions.${action}`);

  const actions = ACTIONS[campaign.status];

  return (
    <Flex direction="column" gap="4">
      <Panel
        title={t("detail.progress")}
        actions={
          <Flex gap="2" wrap="wrap">
            {campaign.status === "DRAFT" && campaign.abTest ? (
              <Button size="sm" variant="outline" onClick={() => setIsSplitting(true)}>
                {t("split.open")}
              </Button>
            ) : null}
            {actions.map((action, i) => {
              const Icon = ICONS[action];
              return (
                <Button
                  key={action}
                  size="sm"
                  variant={i === 0 ? "solid" : "outline"}
                  loading={command.isPending && command.variables?.command === action}
                  disabled={command.isPending}
                  onClick={() =>
                    action === "schedule"
                      ? setIsScheduling(true)
                      : action === "cancel"
                        ? setIsCanceling(true)
                        : run(action)
                  }
                  data-cy={`email-campaign-${action}`}
                >
                  <Icon />
                  {labelOf(action)}
                </Button>
              );
            })}
          </Flex>
        }
      >
        <Flex direction="column" gap="4" px="5" py="5">
          <Flex align="center" justify="space-between" gap="4" wrap="wrap">
            <EmailCampaignStatus campaign={campaign} quota={quota} />
            <Text fontSize="sm" color="text.secondary">
              {t("campaigns.sentOf", {
                sent: sentCount(campaign),
                total: campaign.counts.total,
              })}
              {campaign.estimatedDays && campaign.status !== "DRAFT"
                ? ` · ${t("detail.endsIn", { count: campaign.estimatedDays })}`
                : ""}
            </Text>
          </Flex>
          <ProgressBar value={sentShare(campaign)} ariaLabel={t("detail.progress")} />
          <SimpleGrid columns={{ base: 2, md: 4 }} gap="3">
            {(["QUEUED", "SKIPPED", "FAILED", "SUPPRESSED"] as const).map((status) => (
              <Flex key={status} direction="column">
                <Text fontSize="xs" color="text.muted">
                  {t(`recipients.statuses.${status}`)}
                </Text>
                <Text fontSize="lg" fontWeight="600">
                  {campaign.counts[status]}
                </Text>
              </Flex>
            ))}
          </SimpleGrid>
          {campaign.sharingWith > 0 && campaign.status === "SENDING" ? (
            <Text fontSize="xs" color="text.muted">
              {t("detail.sharing", { count: campaign.sharingWith })}
            </Text>
          ) : null}
        </Flex>
      </Panel>

      {campaign.metrics.sent > 0 || campaign.status !== "DRAFT" ? (
        <EmailCampaignFunnel
          metrics={campaign.metrics}
          isLive={isCampaignLive(campaign)}
        />
      ) : null}

      {campaign.abComparison.length > 1 ? (
        <EmailAbComparison rows={campaign.abComparison} currentId={campaign.id} />
      ) : null}

      <Panel title={t("detail.content")}>
        <Flex direction="column" px="5" py="2">
          <InfoRow
            label={t("review.template")}
            value={
              campaign.templateDeleted
                ? t("detail.templateDeleted", { name: campaign.templateName })
                : campaign.templateName
            }
          />
          <InfoRow
            label={t("editor.subject")}
            value={campaign.subject ?? t("detail.subjectOnStart")}
          />
          {campaign.abTest ? (
            <InfoRow
              label={t("detail.abTest")}
              value={t("campaigns.variationOf", {
                label: campaign.abTest.label,
                test: campaign.abTest.name,
              })}
            />
          ) : null}
        </Flex>
      </Panel>

      <EmailRecipientsTable campaignId={campaign.id} />

      {isScheduling ? (
        <ScheduleDialog
          isOpen
          onClose={() => setIsScheduling(false)}
          current={campaign.scheduledAt}
          isSaving={schedule.isPending}
          onSchedule={(scheduledAt) =>
            schedule.mutate(
              { id: campaign.id, scheduledAt },
              {
                onSuccess: () => {
                  setIsScheduling(false);
                  showSuccess(t("detail.done.schedule"));
                },
              },
            )
          }
        />
      ) : null}
      {isSplitting && campaign.abTest ? (
        <SplitAudienceDialog
          abTestId={campaign.abTest.id}
          onClose={() => setIsSplitting(false)}
        />
      ) : null}
      <ConfirmDialog
        isOpen={isCanceling}
        onClose={() => setIsCanceling(false)}
        onConfirm={() => run("cancel")}
        title={t("detail.cancelTitle")}
        description={t("detail.cancelDescription")}
        confirmLabel={labelOf("cancel")}
        isLoading={command.isPending}
        isDanger
      />
    </Flex>
  );
}
