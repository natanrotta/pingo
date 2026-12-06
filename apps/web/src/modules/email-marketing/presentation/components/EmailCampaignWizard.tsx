import { useMemo, useState } from "react";
import { Box, Button, chakra, Flex, SimpleGrid, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  EMAIL_AB_LABELS,
  emailCampaignSlug,
  ErrorCodes,
  withEmailUtm,
  type EmailAbConflictDetails,
  type EmailRecipientSample,
} from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import { FiCheck, FiChevronLeft, FiChevronRight } from "@/shared/components/icons";
import { FormField } from "@/shared/components/forms/FormField";
import { SelectField } from "@/shared/components/forms/SelectField";
import { Notice } from "@/shared/components/ui/Notice";
import { Panel } from "@/shared/components/ui/Panel";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { useNotify } from "@/shared/hooks/useNotify";
import type { EmailCampaign } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { EmailAudiencePicker } from "@/modules/email-marketing/presentation/components/EmailAudiencePicker";
import { EmailPreview } from "@/modules/email-marketing/presentation/components/EmailPreview";
import { ScheduleFields } from "@/modules/email-marketing/presentation/components/ScheduleFields";
import {
  useCreateEmailCampaign,
  useEmailAbTests,
  useEmailAudiencePreview,
} from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";
import { useEmailTemplates } from "@/modules/email-marketing/presentation/hooks/useEmailTemplates";
import {
  emptyWizard,
  stepErrors,
  submitAction,
  toAudience,
  toCreateRequest,
  WIZARD_STEPS,
  type CampaignKind,
  type WizardState,
  type WizardStep,
} from "@/modules/email-marketing/presentation/utils/campaignWizard";
import { previewSubject } from "@/modules/email-marketing/presentation/utils/previewSubject";
import { defaultSchedule } from "@/modules/email-marketing/presentation/utils/scheduleInput";

interface EmailCampaignWizardProps {
  /** The signed-in user: the sample of the template's preview. */
  recipient: EmailRecipientSample;
  onCreated: (campaign: EmailCampaign) => void;
}

/**
 * The new campaign, in 4 steps: name and type (a single campaign or a
 * variation of a test), the template with its preview, the contacts, and the
 * review (who gets it, who is left out and why, the button's link with its
 * UTM, how many days it takes, and when it goes: now or scheduled).
 */
export function EmailCampaignWizard({ recipient, onCreated }: EmailCampaignWizardProps) {
  const { t } = useTranslation("emailMarketing");
  const { showSuccess, showError } = useNotify();
  const [state, setState] = useState<WizardState>(() => emptyWizard(defaultSchedule()));
  const [step, setStep] = useState<WizardStep>("name");
  const [shown, setShown] = useState<Partial<Record<string, string>>>({});
  const [conflict, setConflict] = useState<number | null>(null);
  const create = useCreateEmailCampaign();
  const { data: templates = [] } = useEmailTemplates();
  const { data: abTests = [] } = useEmailAbTests();
  const index = WIZARD_STEPS.indexOf(step);
  const testId = state.kind === "existingTest" ? state.abTestId || null : null;
  const audience = useMemo(() => toAudience(state.audience), [state.audience]);
  const canPreview =
    index >= 2 &&
    (state.audience.mode === "filter" || state.audience.contactIds.length > 0);
  const { data: preview } = useEmailAudiencePreview(
    { audience, ...(testId ? { abTestId: testId } : {}) },
    canPreview,
  );
  const template = templates.find((item) => item.id === state.templateId);
  const openTests = abTests.filter(
    (test) => test.variations.length < EMAIL_AB_LABELS.length,
  );

  const set = <K extends keyof WizardState>(key: K, value: WizardState[K]) => {
    setState((current) => ({ ...current, [key]: value }));
    setConflict(null);
  };

  const check = (target: WizardStep) => {
    const errors = stepErrors(state, target);
    setShown(
      Object.fromEntries(
        Object.entries(errors).map(([field, code]) => [field, t(`errors.${code}`)]),
      ),
    );
    return Object.keys(errors).length === 0;
  };

  const next = () => {
    if (!check(step)) return;
    const following = WIZARD_STEPS[index + 1];
    if (following) setStep(following);
  };
  const back = () => {
    setShown({});
    const previous = WIZARD_STEPS[index - 1];
    if (previous) setStep(previous);
  };

  const submit = (draft: boolean) => {
    if (!draft && !check("review")) return;
    const action = draft ? "draft" : submitAction(state);
    create.mutate(toCreateRequest(state, action), {
      onSuccess: (campaign) => {
        showSuccess(t(`wizard.created.${action}`));
        onCreated(campaign);
      },
      onError: (error) => {
        if (
          error instanceof AppError &&
          error.code === ErrorCodes.EMAIL_AB_CONTACT_CONFLICT
        ) {
          setConflict((error.details as EmailAbConflictDetails).conflicting);
          setStep("contacts");
          return;
        }
        showError(error);
      },
    });
  };

  const kindOptions: { value: CampaignKind; label: string }[] = [
    { value: "single", label: t("wizard.kindSingle") },
    { value: "existingTest", label: t("wizard.kindExisting") },
    { value: "newTest", label: t("wizard.kindNew") },
  ];

  return (
    <Flex direction="column" gap="4" data-cy="email-campaign-wizard">
      <Flex as="ol" gap="2" wrap="wrap" aria-label={t("wizard.steps")}>
        {WIZARD_STEPS.map((item, i) => (
          <Flex
            as="li"
            key={item}
            align="center"
            gap="2"
            px="3"
            py="1.5"
            borderRadius="full"
            fontSize="sm"
            bg={item === step ? "bg.brand.subtle" : "bg.sunken"}
            color={item === step ? "text.brand" : "text.secondary"}
            aria-current={item === step ? "step" : undefined}
          >
            {i < index ? <FiCheck /> : <Text as="span">{i + 1}</Text>}
            {t(`wizard.step.${item}`)}
          </Flex>
        ))}
        {index >= 2 && preview ? (
          <Text ml="auto" fontSize="sm" fontWeight="600" data-cy="email-wizard-count">
            {t("wizard.recipients", { count: preview.recipients })}
          </Text>
        ) : null}
      </Flex>

      <Panel title={t(`wizard.step.${step}`)}>
        <Flex direction="column" gap="4" px="5" py="5">
          {step === "name" ? (
            <>
              <FormField
                label={t("wizard.name")}
                value={state.name}
                onChange={(value) => set("name", value)}
                error={shown["name"]}
                maxLength={120}
                data-cy="email-wizard-name"
              />
              <SegmentedControl<CampaignKind>
                ariaLabel={t("wizard.kind")}
                value={state.kind}
                onChange={(value) => set("kind", value)}
                options={kindOptions}
              />
              {state.kind === "existingTest" ? (
                <SelectField
                  label={t("wizard.abTest")}
                  value={state.abTestId}
                  onChange={(value) => set("abTestId", value)}
                  error={shown["abTest"]}
                  options={[
                    { value: "", label: t("wizard.abTestPick") },
                    ...openTests.map((test) => ({
                      value: test.id,
                      label: t("wizard.abTestOption", {
                        name: test.name,
                        count: test.variations.length,
                      }),
                    })),
                  ]}
                />
              ) : null}
              {state.kind === "newTest" ? (
                <FormField
                  label={t("wizard.abTestName")}
                  value={state.abTestName}
                  onChange={(value) => set("abTestName", value)}
                  error={shown["abTestName"]}
                  helperText={t("wizard.abTestNameHelper")}
                  maxLength={120}
                />
              ) : null}
            </>
          ) : null}

          {step === "template" ? (
            // `minmax(0, 1fr)` and `minW="0"`: a grid column never grows past its
            // share for the preview's content (a long subject, a wide e-mail).
            <SimpleGrid
              gridTemplateColumns={{ base: "minmax(0, 1fr)", lg: "repeat(2, minmax(0, 1fr))" }}
              gap="4"
            >
              <Flex
                direction="column"
                gap="2"
                minW="0"
                role="radiogroup"
                aria-label={t("wizard.template")}
              >
                {templates.length === 0 ? (
                  <Text fontSize="sm" color="text.muted">
                    {t("wizard.noTemplates")}
                  </Text>
                ) : null}
                {templates.map((item) => (
                  <chakra.button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={item.id === state.templateId}
                    onClick={() => set("templateId", item.id)}
                    textAlign="left"
                    px="4"
                    py="3"
                    borderWidth="1px"
                    borderRadius="lg"
                    borderColor={item.id === state.templateId ? "border.brand" : "border.subtle"}
                    bg={item.id === state.templateId ? "bg.brand.subtle" : "bg.surface"}
                    data-cy="email-wizard-template"
                  >
                    <Text fontSize="sm" fontWeight="600" truncate>
                      {item.name}
                    </Text>
                    <Text fontSize="xs" color="text.muted" truncate>
                      {previewSubject(item.subject, recipient)}
                    </Text>
                  </chakra.button>
                ))}
                {shown["template"] ? (
                  <Text fontSize="sm" color="status.error.fg" role="alert">
                    {shown["template"]}
                  </Text>
                ) : null}
              </Flex>
              {template ? (
                <Box minW="0" overflow="hidden">
                  <Text fontSize="sm" color="text.secondary" mb="2" truncate>
                    {t("editor.subject")}: {previewSubject(template.subject, recipient)}
                  </Text>
                  <EmailPreview
                    draft={{ ...template, preheader: template.preheader ?? "" }}
                    recipient={recipient}
                    title={t("editor.preview")}
                    height="420px"
                  />
                </Box>
              ) : null}
            </SimpleGrid>
          ) : null}

          {step === "contacts" ? (
            <>
              {conflict !== null ? (
                <Notice tone="error" title={t("wizard.conflictTitle")}>
                  {t("wizard.conflict", { count: conflict })}
                </Notice>
              ) : null}
              <EmailAudiencePicker
                value={state.audience}
                onChange={(value) => set("audience", value)}
                abTestId={testId}
                error={shown["contacts"]}
              />
            </>
          ) : null}

          {step === "review" ? (
            <Flex direction="column" gap="4">
              <SimpleGrid columns={{ base: 1, md: 2 }} gap="3">
                <ReviewRow label={t("review.audience")}>
                  {t("wizard.recipients", { count: preview?.recipients ?? 0 })}
                </ReviewRow>
                <ReviewRow label={t("review.leftOut")}>
                  {preview &&
                  preview.withoutEmail + preview.unsubscribed + preview.inOtherVariation > 0
                    ? [
                        preview.withoutEmail > 0
                          ? t("review.withoutEmail", { count: preview.withoutEmail })
                          : null,
                        preview.unsubscribed > 0
                          ? t("review.unsubscribed", { count: preview.unsubscribed })
                          : null,
                        preview.inOtherVariation > 0
                          ? t("review.inOtherVariation", { count: preview.inOtherVariation })
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : t("review.nobodyLeftOut")}
                </ReviewRow>
                <ReviewRow label={t("review.template")}>{template?.name ?? "—"}</ReviewRow>
                <ReviewRow label={t("review.estimate")}>
                  {preview?.estimatedDays
                    ? t("review.days", { count: preview.estimatedDays })
                    : "—"}
                </ReviewRow>
              </SimpleGrid>
              {template ? (
                <ReviewRow label={t("review.button")}>
                  <Text as="span" textStyle="mono" fontSize="xs" wordBreak="break-all">
                    {withEmailUtm(template.ctaUrl, emailCampaignSlug(state.name))}
                  </Text>
                </ReviewRow>
              ) : null}
              {state.kind !== "single" ? (
                <Notice tone="info" title={t("review.splitTitle")}>
                  {t("review.splitDescription")}
                </Notice>
              ) : null}
              <Flex direction="column" gap="2">
                <Text fontSize="sm" fontWeight="600">
                  {t("review.when")}
                </Text>
                <SegmentedControl<WizardState["when"]>
                  ariaLabel={t("review.when")}
                  value={state.when}
                  onChange={(value) => set("when", value)}
                  options={[
                    { value: "now", label: t("review.now") },
                    { value: "schedule", label: t("review.schedule") },
                  ]}
                />
                {state.when === "schedule" ? (
                  <ScheduleFields
                    value={state.schedule}
                    onChange={(value) => set("schedule", value)}
                    error={shown["schedule"]}
                  />
                ) : null}
              </Flex>
            </Flex>
          ) : null}
        </Flex>
      </Panel>

      <Flex justify="space-between" gap="2" wrap="wrap">
        <Button variant="outline" size="sm" onClick={back} disabled={index === 0}>
          <FiChevronLeft />
          {t("wizard.back")}
        </Button>
        <Flex gap="2">
          {step === "review" ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => submit(true)}
                loading={create.isPending && create.variables?.action === "draft"}
                disabled={create.isPending}
                data-cy="email-wizard-draft"
              >
                {t("wizard.saveDraft")}
              </Button>
              <Button
                size="sm"
                onClick={() => submit(false)}
                loading={create.isPending && create.variables?.action !== "draft"}
                disabled={create.isPending || (preview?.recipients ?? 0) === 0}
                data-cy="email-wizard-submit"
              >
                {state.when === "schedule" ? t("wizard.schedule") : t("wizard.start")}
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={next} data-cy="email-wizard-next">
              {t("wizard.next")}
              <FiChevronRight />
            </Button>
          )}
        </Flex>
      </Flex>
    </Flex>
  );
}

function ReviewRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Flex
      direction="column"
      gap="0.5"
      px="4"
      py="3"
      borderWidth="1px"
      borderColor="border.subtle"
      borderRadius="lg"
    >
      <Text fontSize="xs" color="text.muted">
        {label}
      </Text>
      <Text fontSize="sm" color="text.primary">
        {children}
      </Text>
    </Flex>
  );
}
