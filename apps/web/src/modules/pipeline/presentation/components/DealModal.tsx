import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  Box,
  Button,
  chakra,
  Flex,
  Icon,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  DEAL_STATUSES,
  MAX_DEAL_DESCRIPTION_LENGTH,
  MAX_DEAL_VALUE_CENTS,
} from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import {
  ContactFormFields,
  TagSelect,
  useContact,
  useContactForm,
  type Contact,
  type TagWithCount,
} from "@/modules/contacts";
import type {
  DealCard,
  DealStatus,
  PipelineStage,
  UpdateDealInput,
} from "@/modules/pipeline/domain/entities/Pipeline";
import {
  useDeal,
  useRefreshDealContact,
  useSetDealTags,
  useUpdateDeal,
} from "@/modules/pipeline/presentation/hooks/usePipelineDeals";
import {
  daysInStage,
  STAGE_AGE_COLORS,
  stageAgeTone,
} from "@/modules/pipeline/presentation/utils/dealCard";
import { MoneyField } from "@/shared/components/forms/MoneyField";
import { RichTextField } from "@/shared/components/forms/RichTextField";
import { SelectField } from "@/shared/components/forms/SelectField";
import { FiTrash2, FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { PageTabs } from "@/shared/components/ui/PageTabs";
import { useNotify } from "@/shared/hooks/useNotify";
import { formatDateTime } from "@/shared/utils/date";

const FORM_ID = "deal-form";

type DealTab = "deal" | "contact";

interface DealDraft {
  status: DealStatus;
  stageId: string;
  valueCents: number | null;
  tagIds: string[];
  description: string | null;
}

const draftOf = (deal: DealCard): DealDraft => ({
  status: deal.status,
  stageId: deal.stageId,
  valueCents: deal.valueCents,
  tagIds: deal.dealTags.map((tag) => tag.id),
  description: deal.description,
});

const sameIds = (a: string[], b: string[]) =>
  a.length === b.length && a.every((id, index) => id === b[index]);

interface DealModalProps {
  /** The deal shown; null keeps the modal closed. */
  dealId: string | null;
  pipelineId: string;
  stages: PipelineStage[];
  tags: TagWithCount[];
  /** The tags were read: a tag the contact has and they do not was deleted. */
  areTagsLoaded: boolean;
  now: number;
  onClose: () => void;
  /** Won or lost: confirmed (and a reason asked) first. */
  onCloseDeal: (deal: DealCard, status: "WON" | "LOST") => void;
  onReopen: (deal: DealCard) => void;
  onRemove: (deal: DealCard) => void;
  /** An open deal to the top of another open stage. */
  onMoveStage: (deal: DealCard, stageId: string) => void;
}

/**
 * A deal and its contact, as the contact modal is a contact, in two tabs: the
 * deal (status and stage, value and tags two by two, the description last)
 * and the contact's own form. One save keeps both; a deal won or lost is
 * confirmed (and a reason asked) over the modal.
 */
export function DealModal({
  dealId,
  pipelineId,
  stages,
  tags,
  areTagsLoaded,
  now,
  onClose,
  onCloseDeal,
  onReopen,
  onRemove,
  onMoveStage,
}: DealModalProps) {
  const { t } = useTranslation("pipeline");
  const query = useDeal(pipelineId, dealId);
  const deal = query.data;
  const contactQuery = useContact(deal?.contact.id ?? null);
  const contact = contactQuery.data;
  const [tab, setTab] = useState<DealTab>("deal");
  const [state, setState] = useState({ hasChanges: false, isSaving: false });

  const close = () => {
    setTab("deal");
    onClose();
  };

  const renderBody = () => {
    const error = query.error ?? contactQuery.error;
    if (error) {
      const isGone = error instanceof AppError && error.statusCode === 404;
      return (
        <Stack gap="2" align="flex-start" p="6">
          <Text fontSize="sm" color="text.muted">
            {t(isGone ? "deals.modal.notFound" : "deals.modal.loadError")}
          </Text>
          {isGone ? null : (
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                void query.refetch();
                if (contactQuery.isError) void contactQuery.refetch();
              }}
            >
              {t("error.retry")}
            </Button>
          )}
        </Stack>
      );
    }
    if (!deal || !contact) {
      return (
        <Stack gap="4" p="6" aria-hidden>
          <Skeleton h="8" w="48" />
          <SimpleGrid columns={{ base: 1, md: 2 }} gap="4">
            <Skeleton h="16" />
            <Skeleton h="16" />
            <Skeleton h="16" />
            <Skeleton h="16" />
          </SimpleGrid>
          <Skeleton h="32" />
        </Stack>
      );
    }
    return (
      <DealEditor
        key={deal.id}
        deal={deal}
        contact={contact}
        pipelineId={pipelineId}
        stages={stages}
        tags={tags}
        areTagsLoaded={areTagsLoaded}
        now={now}
        tab={tab}
        onTabChange={setTab}
        onStateChange={setState}
        onDone={close}
        onCloseDeal={onCloseDeal}
        onReopen={onReopen}
        onMoveStage={onMoveStage}
      />
    );
  };

  return (
    <AppModal
      isOpen={dealId !== null}
      onClose={close}
      title={t("deals.modal.title")}
      description={deal ? t("deals.modal.description", { name: deal.contact.name }) : undefined}
      size="lg"
      allowOverflow
      isBodyFlush
      primaryActionLabel={t("deals.modal.save")}
      primaryActionFormId={FORM_ID}
      isPrimaryLoading={state.isSaving}
      isPrimaryDisabled={!deal || !contact || !state.hasChanges}
      cancelActionIcon={<FiX aria-hidden />}
      footerLeft={
        deal ? (
          <Button
            variant={"dangerOutline" as "outline"}
            onClick={() => onRemove(deal)}
            data-cy="pipeline-deal-remove"
          >
            <Icon boxSize={3.5} aria-hidden>
              <FiTrash2 />
            </Icon>
            {t("deals.modal.remove")}
          </Button>
        ) : undefined
      }
    >
      {renderBody()}
    </AppModal>
  );
}

interface DealEditorProps {
  deal: DealCard;
  contact: Contact;
  pipelineId: string;
  stages: PipelineStage[];
  tags: TagWithCount[];
  areTagsLoaded: boolean;
  now: number;
  tab: DealTab;
  onTabChange: (tab: DealTab) => void;
  /** What the modal's save button says: anything to save, a save under way. */
  onStateChange: (state: { hasChanges: boolean; isSaving: boolean }) => void;
  onDone: () => void;
  onCloseDeal: (deal: DealCard, status: "WON" | "LOST") => void;
  onReopen: (deal: DealCard) => void;
  onMoveStage: (deal: DealCard, stageId: string) => void;
}

/** The two forms of one deal, mounted per deal (`key`): they start from it. */
function DealEditor({
  deal,
  contact,
  pipelineId,
  stages,
  tags,
  areTagsLoaded,
  now,
  tab,
  onTabChange,
  onStateChange,
  onDone,
  onCloseDeal,
  onReopen,
  onMoveStage,
}: DealEditorProps) {
  const { t } = useTranslation("pipeline");
  const { showSuccess } = useNotify();
  const updateDeal = useUpdateDeal(pipelineId);
  const setDealTags = useSetDealTags(pipelineId);
  const refreshContact = useRefreshDealContact(pipelineId);
  const contactForm = useContactForm({ contact, tags, areTagsLoaded });
  const [form, setForm] = useState<DealDraft>(() => draftOf(deal));
  const change = <K extends keyof DealDraft>(field: K, value: DealDraft[K]) =>
    setForm((current) => ({ ...current, [field]: value }));

  const isOpenStatus = form.status === "OPEN";
  const fields: UpdateDealInput = {};
  if (form.valueCents !== deal.valueCents) fields.valueCents = form.valueCents;
  if (form.description !== deal.description) fields.description = form.description;
  const hasFields = Object.keys(fields).length > 0;
  const tagsChanged = !sameIds(form.tagIds, deal.dealTags.map((tag) => tag.id));
  const stageChanged = deal.status === "OPEN" && isOpenStatus && form.stageId !== deal.stageId;
  const statusChanged = form.status !== deal.status;
  const isTooLong = (form.description?.length ?? 0) > MAX_DEAL_DESCRIPTION_LENGTH;
  const hasChanges =
    !isTooLong &&
    (hasFields || tagsChanged || stageChanged || statusChanged || contactForm.hasChanges);
  const isSaving = updateDeal.isPending || setDealTags.isPending || contactForm.isSaving;

  useEffect(() => {
    onStateChange({ hasChanges, isSaving });
  }, [hasChanges, isSaving, onStateChange]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    // A form in a modal opened from this one (a new tag) is not this form.
    if (event.target !== event.currentTarget) return;
    if (!hasChanges) return;
    if (contactForm.hasChanges) {
      const saved = await contactForm.save();
      if (saved === "invalid") return onTabChange("contact");
      void refreshContact(deal.id);
    }
    try {
      await Promise.all([
        hasFields ? updateDeal.mutateAsync({ id: deal.id, input: fields }) : null,
        tagsChanged ? setDealTags.mutateAsync({ id: deal.id, tagIds: form.tagIds }) : null,
      ]);
    } catch {
      // Said by the hooks; the modal stays, with what was typed.
      return onTabChange("deal");
    }
    if (stageChanged) onMoveStage(deal, form.stageId);
    if (hasFields || tagsChanged || contactForm.hasChanges) showSuccess(t("deals.modal.saved"));
    // Won or lost is confirmed over this modal, which the board closes then.
    if (statusChanged && form.status !== "OPEN") return onCloseDeal(deal, form.status);
    if (statusChanged) onReopen(deal);
    onDone();
  };

  const stageOptions = (deal.status === "OPEN"
    ? stages.filter((item) => item.kind !== "EXIT")
    : stages.filter((item) => item.id === deal.stageId)
  ).map((item) => ({ value: item.id, label: item.name }));
  const days = daysInStage(deal.stageEnteredAt, now);
  const hasContactError =
    contactForm.formError !== null || Object.values(contactForm.errors).some(Boolean);

  return (
    <chakra.form
      id={FORM_ID}
      onSubmit={(event) => void handleSubmit(event)}
      noValidate
      data-cy="pipeline-deal-modal"
    >
      <PageTabs
        items={[
          { value: "deal", label: t("deals.modal.tabs.deal") },
          {
            value: "contact",
            label: t("deals.modal.tabs.contact"),
            hasAlert: hasContactError,
            alertLabel: t("deals.modal.tabs.contactError"),
          },
        ]}
        value={tab}
        onChange={(value) => onTabChange(value as DealTab)}
        ariaLabel={t("deals.modal.tabs.label")}
      >
        <Box p="6">
          {tab === "deal" ? (
            <Stack gap="4">
              <SimpleGrid columns={{ base: 1, md: 2 }} gap="4">
                <SelectField
                  label={t("deals.modal.status")}
                  value={form.status}
                  onChange={(status) => change("status", status as DealStatus)}
                  options={DEAL_STATUSES.map((value) => ({
                    value,
                    label: t(`deals.status.${value}`),
                  }))}
                  data-cy="pipeline-deal-status"
                />
                <SelectField
                  label={t("deals.modal.stage")}
                  value={deal.status === "OPEN" && isOpenStatus ? form.stageId : deal.stageId}
                  onChange={(stageId) => change("stageId", stageId)}
                  options={stageOptions}
                  isDisabled={deal.status !== "OPEN" || !isOpenStatus}
                  data-cy="pipeline-deal-stage"
                />
                <MoneyField
                  label={t("deals.fields.value")}
                  value={form.valueCents}
                  onChange={(cents) => change("valueCents", cents)}
                  max={MAX_DEAL_VALUE_CENTS}
                  data-cy="pipeline-deal-value"
                />
                <TagSelect
                  tags={tags}
                  value={form.tagIds}
                  onChange={(tagIds) => change("tagIds", tagIds)}
                  label={t("deals.modal.dealTags")}
                  placeholder={t("deals.tagsPlaceholder")}
                />
              </SimpleGrid>
              <RichTextField
                label={t("deals.fields.description")}
                placeholder={t("deals.fields.descriptionPlaceholder")}
                value={form.description}
                onChange={(description) => change("description", description)}
                maxLength={MAX_DEAL_DESCRIPTION_LENGTH}
                data-cy="pipeline-deal-description"
              />
              <Flex
                data-cy="pipeline-deal-details"
                columnGap="4"
                rowGap="1"
                wrap="wrap"
                pt="3"
                borderTopWidth="1px"
                borderColor="border.subtle"
                fontSize="xs"
                color="text.muted"
              >
                <Detail label={t("deals.modal.inStage")}>
                  <chakra.span
                    color={STAGE_AGE_COLORS[stageAgeTone(days)]}
                    data-cy="pipeline-deal-since"
                  >
                    {t("deals.ageLabel", { count: days })} ·{" "}
                    {t("deals.modal.since", { date: formatDateTime(deal.stageEnteredAt) })}
                  </chakra.span>
                </Detail>
                {deal.status === "LOST" && deal.lostReason ? (
                  <Detail label={t("deals.modal.lostReason")}>{deal.lostReason}</Detail>
                ) : null}
              </Flex>
            </Stack>
          ) : (
            <ContactFormFields form={contactForm} contact={contact} tags={tags} />
          )}
        </Box>
      </PageTabs>
    </chakra.form>
  );
}

/** One read-only fact of the deal, on the line under the form. */
function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Text as="span">
      {label}:{" "}
      <chakra.span color="text.secondary" fontWeight="500">
        {children}
      </chakra.span>
    </Text>
  );
}
