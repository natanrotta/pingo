import { FIELD_HEIGHT } from "@pingo/theme";
import { memo, useMemo, useState, type ReactNode } from "react";
import { Box, Button, Flex, Grid, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { EMAIL_CAMPAIGN_LIMITS } from "@pingo/shared-types";
import type {
  EmailCampaign,
  EmailCampaignAction,
  EmailTemplate,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { CampaignAudiencePicker } from "@/modules/email-marketing/presentation/components/CampaignAudiencePicker";
import { EmailPreview } from "@/modules/email-marketing/presentation/components/EmailPreview";
import { EmailTemplateSelect } from "@/modules/email-marketing/presentation/components/EmailTemplateSelect";
import { ScheduleFields } from "@/shared/components/forms/ScheduleFields";
import { useCreateEmailCampaign } from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";
import { useEmailConnection } from "@/modules/email-marketing/presentation/hooks/useEmailConnection";
import { useEmailTemplates } from "@/modules/email-marketing/presentation/hooks/useEmailTemplates";
import {
  emptyCampaign,
  NEW_CAMPAIGN_STEPS,
  quickSchedules,
  selectedCount,
  stepErrors,
  submitAction,
  toCreateRequest,
  type NewCampaignState,
  type NewCampaignStep,
} from "@/modules/email-marketing/presentation/utils/newCampaign";
import {
  defaultSchedule,
  formatSchedule,
  toScheduledAt,
} from "@/shared/utils/scheduleInput";
import { FormField } from "@/shared/components/forms/FormField";
import { FiCalendar, FiSend } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { Stepper } from "@/shared/components/ui/Stepper";
import { useNotify } from "@/shared/hooks/useNotify";

interface EmailCampaignCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (campaign: EmailCampaign) => void;
}

/**
 * A new campaign in three steps: its name, template and when it goes out;
 * who gets it; and a summary with the e-mail as it is sent. A draft can be
 * saved from any step once it has a name, a template and a contact.
 * Rendered only while open, so each opening starts blank.
 */
export function EmailCampaignCreateModal({
  isOpen,
  onClose,
  onCreated,
}: EmailCampaignCreateModalProps) {
  const { t } = useTranslation("emailMarketing");
  const { showSuccess } = useNotify();
  const [state, setState] = useState<NewCampaignState>(() =>
    emptyCampaign(defaultSchedule()),
  );
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState<Set<NewCampaignStep>>(new Set());
  const { data: templates = [], isPending: templatesPending } = useEmailTemplates();
  const create = useCreateEmailCampaign();
  const step = NEW_CAMPAIGN_STEPS[index] ?? "config";
  const template = templates.find((item) => item.id === state.templateId) ?? null;
  const patch = (next: Partial<NewCampaignState>) =>
    setState((current) => ({ ...current, ...next }));

  const errorsOf = (of: NewCampaignStep) =>
    shown.has(of) ? stepErrors(state, of) : {};
  const errorText = (code: string | undefined) =>
    code
      ? t(`newCampaign.errors.${code}`, { max: EMAIL_CAMPAIGN_LIMITS.maxContactIds })
      : undefined;

  /** Shows the step's problems; `true` when there are none. */
  const check = (of: NewCampaignStep) => {
    const errors = stepErrors(state, of);
    if (Object.keys(errors).length === 0) return true;
    setShown((current) => new Set(current).add(of));
    return false;
  };
  const goTo = (target: number) => {
    for (let i = 0; i < target; i += 1) {
      const of = NEW_CAMPAIGN_STEPS[i];
      if (of && !check(of)) {
        setIndex(i);
        return;
      }
    }
    setIndex(target);
  };

  const submit = (action: EmailCampaignAction) => {
    const config = stepErrors(state, "config");
    // A draft needs no schedule yet.
    const isConfigDone =
      action === "draft" ? !config.name && !config.template : check("config");
    if (!isConfigDone) {
      setShown((current) => new Set(current).add("config"));
      setIndex(0);
      return;
    }
    if (!check("contacts")) {
      setIndex(1);
      return;
    }
    create.mutate(toCreateRequest(state, action), {
      onSuccess: (campaign) => {
        showSuccess(t(`newCampaign.created.${action}`));
        onCreated(campaign);
      },
    });
  };

  const isLast = index === NEW_CAMPAIGN_STEPS.length - 1;
  const action = submitAction(state);
  const stepNames = NEW_CAMPAIGN_STEPS.map((name) => t(`newCampaign.steps.${name}`));

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t("newCampaign.title")}
      size="xl"
      scrollBehavior="inside"
      isBodyFill
      allowOverflow={step === "config"}
      footerLeft={
        <Button
          variant="outline"
          onClick={() => submit("draft")}
          loading={create.isPending && create.variables?.action === "draft"}
          disabled={create.isPending}
          data-cy="email-campaign-save-draft"
        >
          {t("newCampaign.saveDraft")}
        </Button>
      }
      cancelActionLabel={index > 0 ? t("newCampaign.back") : undefined}
      onCancelAction={index > 0 ? () => setIndex(index - 1) : undefined}
      primaryActionLabel={
        isLast ? t(`newCampaign.submit.${action}`) : t("newCampaign.continue")
      }
      primaryActionIcon={
        isLast ? action === "schedule" ? <FiCalendar /> : <FiSend /> : undefined
      }
      submitOnEnter
      onPrimaryAction={() => (isLast ? submit(action) : goTo(index + 1))}
      isPrimaryLoading={create.isPending && create.variables?.action !== "draft"}
      isPrimaryDisabled={create.isPending}
    >
      <Stack gap="5" flex="1" minH="0" data-cy="email-campaign-create">
        <Stepper
          steps={stepNames}
          current={index}
          ariaLabel={t("newCampaign.stepsLabel")}
          onStepClick={setIndex}
        />
        {step === "config" ? (
          <ConfigStep
            state={state}
            templates={templates}
            templatesPending={templatesPending}
            onChange={patch}
            errors={{
              name: errorText(errorsOf("config").name),
              template: errorText(errorsOf("config").template),
              schedule: errorText(errorsOf("config").schedule),
            }}
          />
        ) : null}
        {step === "contacts" ? (
          <CampaignAudiencePicker
            filter={state.filter}
            selection={state.selection}
            onChange={patch}
            error={errorText(errorsOf("contacts").contacts)}
          />
        ) : null}
        {step === "review" ? (
          <ReviewStep state={state} template={template} onEdit={setIndex} />
        ) : null}
      </Stack>
    </AppModal>
  );
}

function ConfigStep({
  state,
  templates,
  templatesPending,
  onChange,
  errors,
}: {
  state: NewCampaignState;
  templates: EmailTemplate[];
  templatesPending: boolean;
  onChange: (next: Partial<NewCampaignState>) => void;
  errors: { name?: string; template?: string; schedule?: string };
}) {
  const { t } = useTranslation("emailMarketing");
  const picks = useMemo(() => quickSchedules(), []);
  return (
    <Stack gap="4">
      <FormField
        label={t("newCampaign.name")}
        placeholder={t("newCampaign.namePlaceholder")}
        value={state.name}
        onChange={(name) => onChange({ name })}
        error={errors.name}
        required
        data-cy="email-campaign-name"
      />
      <Stack gap="1.5">
        <Text fontSize="xs" color="text.secondary" fontWeight="500">
          {t("newCampaign.template")}
        </Text>
        <EmailTemplateSelect
          templates={templates}
          value={state.templateId}
          onChange={(templateId) => onChange({ templateId })}
          label={t("newCampaign.template")}
          error={errors.template}
          isLoading={templatesPending}
        />
        {errors.template ? (
          <Text fontSize="sm" color="status.error.fg" role="alert">
            {errors.template}
          </Text>
        ) : null}
      </Stack>
      <Stack gap="2">
        <Text fontSize="xs" color="text.secondary" fontWeight="500">
          {t("newCampaign.when")}
        </Text>
        <SegmentedControl<NewCampaignState["when"]>
          ariaLabel={t("newCampaign.when")}
          value={state.when}
          onChange={(when) => onChange({ when })}
          options={[
            { value: "now", label: t("newCampaign.whenNow"), icon: <FiSend /> },
            { value: "schedule", label: t("newCampaign.whenSchedule"), icon: <FiCalendar /> },
          ]}
        />
        {state.when === "schedule" ? (
          <Stack gap="3" pt="1">
            <Flex gap="2" wrap="wrap">
              {picks.map((pick) => {
                const isActive =
                  pick.value.date === state.schedule.date &&
                  pick.value.time === state.schedule.time;
                return (
                  <Button
                    key={pick.key}
                    h={FIELD_HEIGHT}
                    size="sm"
                    variant="outline"
                    borderColor={isActive ? "border.brand" : undefined}
                    bg={isActive ? "bg.muted" : undefined}
                    aria-pressed={isActive}
                    onClick={() => onChange({ schedule: pick.value })}
                    data-cy={`email-schedule-pick-${pick.key}`}
                  >
                    {t(`newCampaign.picks.${pick.key}`)}
                  </Button>
                );
              })}
            </Flex>
            <ScheduleFields
              value={state.schedule}
              onChange={(schedule) => onChange({ schedule })}
              error={errors.schedule}
              dataCy="email-schedule"
            />
          </Stack>
        ) : (
          <Text fontSize="xs" color="text.muted">
            {t("newCampaign.whenNowHelper")}
          </Text>
        )}
      </Stack>
    </Stack>
  );
}

const ReviewRow = memo(function ReviewRow({
  label,
  value,
  onEdit,
  dataCy,
}: {
  label: string;
  value: ReactNode;
  onEdit: () => void;
  dataCy: string;
}) {
  const { t } = useTranslation("emailMarketing");
  return (
    <Flex
      align="center"
      gap="3"
      py="3"
      borderBottomWidth="1px"
      borderColor="border.subtle"
      data-cy={dataCy}
    >
      <Text fontSize="sm" color="text.muted" w="110px" flexShrink={0}>
        {label}
      </Text>
      <Box flex="1" minW={0} fontSize="sm" fontWeight="500">
        {value}
      </Box>
      <Button size="xs" variant="ghost" onClick={onEdit} aria-label={`${t("newCampaign.edit")} ${label}`}>
        {t("newCampaign.edit")}
      </Button>
    </Flex>
  );
});

function ReviewStep({
  state,
  template,
  onEdit,
}: {
  state: NewCampaignState;
  template: EmailTemplate | null;
  onEdit: (index: number) => void;
}) {
  const { t } = useTranslation("emailMarketing");
  const { data: connection } = useEmailConnection();
  const scheduledAt = state.when === "schedule" ? toScheduledAt(state.schedule) : null;
  const when = scheduledAt
    ? t("newCampaign.review.scheduled", formatSchedule(scheduledAt))
    : t("newCampaign.review.now");
  const count = selectedCount(state.selection);

  return (
    <Grid templateColumns={{ base: "1fr", md: "minmax(0, 5fr) minmax(0, 6fr)" }} gap="5">
      <Box>
        <ReviewRow
          label={t("newCampaign.review.name")}
          value={state.name.trim()}
          onEdit={() => onEdit(0)}
          dataCy="email-review-name"
        />
        <ReviewRow
          label={t("newCampaign.review.when")}
          value={when}
          onEdit={() => onEdit(0)}
          dataCy="email-review-when"
        />
        <ReviewRow
          label={t("newCampaign.review.template")}
          value={
            <>
              <Text truncate>{template?.name ?? "—"}</Text>
              {template ? (
                <Text fontSize="xs" color="text.muted" fontWeight="400" truncate>
                  {template.subject}
                </Text>
              ) : null}
            </>
          }
          onEdit={() => onEdit(0)}
          dataCy="email-review-template"
        />
        <ReviewRow
          label={t("newCampaign.review.recipients")}
          value={t("newCampaign.review.contacts", { count })}
          onEdit={() => onEdit(1)}
          dataCy="email-review-recipients"
        />
        <Text fontSize="xs" color="text.muted" pt="3">
          {t("newCampaign.review.skipped")}
        </Text>
      </Box>
      <Stack gap="0" borderWidth="1px" borderColor="border.subtle" borderRadius="lg" overflow="hidden">
        <Box px="3" py="2" bg="bg.sunken" borderBottomWidth="1px" borderColor="border.subtle" fontSize="xs">
          {connection ? (
            <Text color="text.secondary" truncate>
              {t("newCampaign.review.from", {
                name: connection.fromName,
                email: connection.fromEmail,
              })}
            </Text>
          ) : null}
          <Text fontWeight="500" truncate>
            {template?.subject ?? ""}
          </Text>
        </Box>
        {template ? (
          <EmailPreview
            html={template.html}
            title={t("newCampaign.review.preview")}
            height="360px"
          />
        ) : null}
      </Stack>
    </Grid>
  );
}
