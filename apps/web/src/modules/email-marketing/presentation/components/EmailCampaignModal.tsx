import { useAuth } from "@/modules/auth";
import { useState } from "react";
import { Box, Button } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  FiCalendar,
  FiPause,
  FiPlay,
  FiSend,
  FiX,
} from "@/shared/components/icons";
import { SectionCardSkeleton } from "@/shared/components/skeletons/SectionCardSkeleton";
import { AppModal } from "@/shared/components/ui/AppModal";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { PageTabs } from "@/shared/components/ui/PageTabs";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { useNotify } from "@/shared/hooks/useNotify";
import type { EmailCampaignCommand } from "@/modules/email-marketing/domain/repositories/EmailCampaignRepository";
import type { EmailCampaignDetail } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { EmailCampaignSummary } from "@/modules/email-marketing/presentation/components/EmailCampaignSummary";
import { EmailRecipientsTable } from "@/modules/email-marketing/presentation/components/EmailRecipientsTable";
import { ScheduleDialog } from "@/modules/email-marketing/presentation/components/ScheduleDialog";
import {
  useEmailCampaign,
  useEmailCampaignCommand,
  useScheduleEmailCampaign,
} from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";
import { CAMPAIGN_TONES } from "@/modules/email-marketing/presentation/utils/campaignDisplay";

type Action = EmailCampaignCommand | "schedule";

/** What each status can do, in the order of the header. */
const ACTIONS: Record<EmailCampaignDetail["status"], Action[]> = {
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
  cancel: null,
} as const;

type Tab = "summary" | "recipients";

interface EmailCampaignModalProps {
  /** The campaign shown; `null` closes it. */
  campaignId: string | null;
  onClose: () => void;
  /** "Ver template". */
  onOpenTemplate: (templateId: string) => void;
}

/** A campaign in a modal: its state and actions in the header, Resumo (the
 *  numbers, the problems, the content) and Contatos (who got it). */
export function EmailCampaignModal({
  campaignId,
  onClose,
  onOpenTemplate,
}: EmailCampaignModalProps) {
  const { t } = useTranslation("emailMarketing");
  const { showSuccess } = useNotify();
  const [tab, setTab] = useState<Tab>("summary");
  // The campaign stays on screen while the modal closes (its exit
  // animation); another one opens on its summary.
  const [shownId, setShownId] = useState(campaignId);
  if (campaignId !== null && campaignId !== shownId) {
    setShownId(campaignId);
    setTab("summary");
  }
  const { data: campaign, isPending, isError } = useEmailCampaign(shownId);
  const command = useEmailCampaignCommand();
  const schedule = useScheduleEmailCampaign();
  const [isScheduling, setIsScheduling] = useState(false);
  const [isCanceling, setIsCanceling] = useState(false);

  const run = (action: EmailCampaignCommand) => {
    if (!campaign) return;
    command.mutate(
      { id: campaign.id, command: action },
      {
        onSuccess: () => {
          setIsCanceling(false);
          showSuccess(t(`detail.done.${action}`));
        },
      },
    );
  };

  const labelOf = (action: Action) =>
    action === "start" && campaign?.status === "SCHEDULED"
      ? t("detail.actions.sendNow")
      : action === "schedule" && campaign?.status === "SCHEDULED"
        ? t("detail.reschedule")
        : action === "cancel" && campaign?.status === "DRAFT"
          ? t("detail.actions.discard")
          : t(`detail.actions.${action}`);

  const active = useAuth().user?.active;
  const actions =
    campaign && active?.role === "ADMIN"
      ? ACTIONS[campaign.status].filter(
          (action) =>
            active.features.includes("CONTACTS") ||
            !["start", "schedule", "resume"].includes(action),
        )
      : [];

  return (
    <AppModal
      isOpen={campaignId !== null}
      onClose={onClose}
      title={campaign?.name ?? t("detail.title")}
      titleAfter={
        campaign ? (
          <StatusBadge
            status={CAMPAIGN_TONES[campaign.status]}
            label={t(`campaigns.status.${campaign.status}`)}
            isPending={campaign.status === "SENDING"}
          />
        ) : null
      }
      headerActions={
        actions.length > 0
          ? actions.map((action) => {
              const Icon = ICONS[action];
              const isCancel = action === "cancel";
              return (
                <Button
                  key={action}
                  size="sm"
                  variant={isCancel ? "ghost" : "outline"}
                  colorPalette={isCancel ? "red" : undefined}
                  loading={
                    command.isPending && command.variables?.command === action
                  }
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
                  {Icon ? <Icon /> : null}
                  {labelOf(action)}
                </Button>
              );
            })
          : undefined
      }
      size="xl"
      scrollBehavior="inside"
      isBodyFlush
      isBodyFill
      isTabbed
      hideFooter
    >
      {isPending && shownId ? (
        <Box p="6">
          <SectionCardSkeleton lines={6} />
        </Box>
      ) : isError || !campaign ? (
        <EmptyState
          title={t("detail.notFound")}
          description={t("templates.loadErrorDescription")}
          size="sm"
        />
      ) : (
        <PageTabs
          items={[
            { value: "summary", label: t("detail.tabs.summary") },
            { value: "recipients", label: t("detail.tabs.recipients") },
          ]}
          value={tab}
          onChange={(value) => setTab(value as Tab)}
          ariaLabel={t("detail.tabs.label")}
          isFill
        >
          {tab === "summary" ? (
            <Box flex="1" minH="0" overflowY="auto">
              <EmailCampaignSummary
                campaign={campaign}
                onOpenTemplate={onOpenTemplate}
              />
            </Box>
          ) : (
            <EmailRecipientsTable campaign={campaign} />
          )}
        </PageTabs>
      )}

      {isScheduling && campaign ? (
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
    </AppModal>
  );
}
