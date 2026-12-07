import { useState, type FormEvent, type ReactNode } from "react";
import {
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
import { TagChip, TagSelect, type TagWithCount } from "@/modules/contacts";
import type {
  DealCard,
  DealStatus,
  PipelineStage,
  UpdateDealInput,
} from "@/modules/pipeline/domain/entities/Pipeline";
import {
  useDeal,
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
import { FiTrash2, FiUser, FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { useNotify } from "@/shared/hooks/useNotify";
import { formatDateTime } from "@/shared/utils/date";
import { formatPhoneDisplay } from "@/shared/utils/phone";

const FORM_ID = "deal-form";

interface DealDraft {
  dealId: string;
  status: DealStatus;
  stageId: string;
  valueCents: number | null;
  tagIds: string[];
  description: string | null;
}

const draftOf = (deal: DealCard): DealDraft => ({
  dealId: deal.id,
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
  now: number;
  onClose: () => void;
  /** Won or lost: confirmed (and a reason asked) first. */
  onCloseDeal: (deal: DealCard, status: "WON" | "LOST") => void;
  onReopen: (deal: DealCard) => void;
  onRemove: (deal: DealCard) => void;
  onViewContact: (contactId: string) => void;
  /** An open deal to the top of another open stage. */
  onMoveStage: (deal: DealCard, stageId: string) => void;
}

/**
 * A deal, as the contact modal is a contact: its status and stage, value and
 * tags two by two, the description last, and the facts (contact, time in the
 * stage, the contact's tags) on the line under them. Saved all at once; a
 * deal won or lost is confirmed (and a reason asked) on saving.
 */
export function DealModal({
  dealId,
  pipelineId,
  stages,
  tags,
  now,
  onClose,
  onCloseDeal,
  onReopen,
  onRemove,
  onViewContact,
  onMoveStage,
}: DealModalProps) {
  const { t } = useTranslation("pipeline");
  const { showSuccess } = useNotify();
  const query = useDeal(pipelineId, dealId);
  const updateDeal = useUpdateDeal(pipelineId);
  const setDealTags = useSetDealTags(pipelineId);
  const deal = query.data;
  const [draft, setDraft] = useState<DealDraft | null>(null);
  const form = deal ? (draft?.dealId === deal.id ? draft : draftOf(deal)) : null;
  const change = <K extends keyof DealDraft>(field: K, value: DealDraft[K]) => {
    if (form) setDraft({ ...form, [field]: value });
  };

  const isOpenStatus = form?.status === "OPEN";
  const fields: UpdateDealInput = {};
  if (deal && form) {
    if (form.valueCents !== deal.valueCents) fields.valueCents = form.valueCents;
    if (form.description !== deal.description) fields.description = form.description;
  }
  const tagsChanged =
    !!deal && !!form && !sameIds(form.tagIds, deal.dealTags.map((tag) => tag.id));
  const stageChanged =
    !!deal && !!form && deal.status === "OPEN" && isOpenStatus && form.stageId !== deal.stageId;
  const statusChanged = !!deal && !!form && form.status !== deal.status;
  const hasChanges =
    Object.keys(fields).length > 0 || tagsChanged || stageChanged || statusChanged;
  const isTooLong = (form?.description?.length ?? 0) > MAX_DEAL_DESCRIPTION_LENGTH;
  const isSaving = updateDeal.isPending || setDealTags.isPending;

  const close = () => {
    setDraft(null);
    onClose();
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    // A form in a modal opened from this one (a new tag) is not this form.
    if (event.target !== event.currentTarget) return;
    if (!deal || !form || !hasChanges || isTooLong) return;
    try {
      await Promise.all([
        Object.keys(fields).length > 0
          ? updateDeal.mutateAsync({ id: deal.id, input: fields })
          : null,
        tagsChanged ? setDealTags.mutateAsync({ id: deal.id, tagIds: form.tagIds }) : null,
      ]);
    } catch {
      // Said by the hooks; the modal stays, with what was typed.
      return;
    }
    if (stageChanged) onMoveStage(deal, form.stageId);
    if (Object.keys(fields).length > 0 || tagsChanged) showSuccess(t("deals.modal.saved"));
    // Won or lost is confirmed over this modal, which the board closes then.
    if (statusChanged && form.status !== "OPEN") return onCloseDeal(deal, form.status);
    if (statusChanged) onReopen(deal);
    close();
  };

  const stageOptions = (current: DealCard) =>
    (current.status === "OPEN" ? stages.filter((item) => item.kind !== "EXIT") : stages.filter((item) => item.id === current.stageId))
      .map((item) => ({ value: item.id, label: item.name }));

  const renderBody = () => {
    if (query.isError) {
      const isGone = query.error instanceof AppError && query.error.statusCode === 404;
      return (
        <Stack gap="2" align="flex-start">
          <Text fontSize="sm" color="text.muted">
            {t(isGone ? "deals.modal.notFound" : "deals.modal.loadError")}
          </Text>
          {isGone ? null : (
            <Button size="xs" variant="outline" onClick={() => void query.refetch()}>
              {t("error.retry")}
            </Button>
          )}
        </Stack>
      );
    }
    if (!deal || !form) {
      return (
        <Stack gap="4" aria-hidden>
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
    const days = daysInStage(deal.stageEnteredAt, now);
    return (
      <chakra.form
        id={FORM_ID}
        onSubmit={(event) => void handleSubmit(event)}
        noValidate
        data-cy="pipeline-deal-modal"
      >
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
              options={stageOptions(deal)}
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
            rowGap="1.5"
            wrap="wrap"
            align="center"
            pt="3"
            borderTopWidth="1px"
            borderColor="border.subtle"
            fontSize="xs"
            color="text.muted"
          >
            <Detail label={t("deals.modal.contact")}>{deal.contact.name}</Detail>
            {deal.contact.email ? (
              <Detail label={t("deals.modal.email")}>{deal.contact.email}</Detail>
            ) : null}
            {deal.contact.phone ? (
              <Detail label={t("deals.modal.phone")}>
                {formatPhoneDisplay(deal.contact.phone)}
              </Detail>
            ) : null}
            <Detail label={t("deals.modal.inStage")}>
              <chakra.span color={STAGE_AGE_COLORS[stageAgeTone(days)]} data-cy="pipeline-deal-since">
                {t("deals.ageLabel", { count: days })} ·{" "}
                {t("deals.modal.since", { date: formatDateTime(deal.stageEnteredAt) })}
              </chakra.span>
            </Detail>
            {deal.status === "LOST" && deal.lostReason ? (
              <Detail label={t("deals.modal.lostReason")}>{deal.lostReason}</Detail>
            ) : null}
            <Detail label={t("deals.modal.contactTags")}>
              {deal.contactTags.length > 0 ? (
                <Flex as="span" display="inline-flex" gap="1" wrap="wrap">
                  {deal.contactTags.map((tag) => (
                    <TagChip key={tag.id} label={tag.label} color={tag.color} />
                  ))}
                </Flex>
              ) : (
                t("deals.modal.none")
              )}
            </Detail>
          </Flex>
        </Stack>
      </chakra.form>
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
      primaryActionLabel={t("deals.modal.save")}
      primaryActionFormId={FORM_ID}
      isPrimaryLoading={isSaving}
      isPrimaryDisabled={!hasChanges || isTooLong}
      cancelActionIcon={<FiX aria-hidden />}
      footerLeft={
        deal ? (
          <Flex gap="2">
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
            <Button variant="ghost" onClick={() => onViewContact(deal.contact.id)}>
              <Icon boxSize={3.5} aria-hidden>
                <FiUser />
              </Icon>
              {t("deals.modal.viewContact")}
            </Button>
          </Flex>
        ) : undefined
      }
    >
      {renderBody()}
    </AppModal>
  );
}

/** One read-only fact of the deal, on the line under the form. */
function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Flex as="span" display="inline-flex" align="center" gap="1.5">
      {label}:
      <chakra.span color="text.secondary" fontWeight="500" display="inline-flex" alignItems="center">
        {children}
      </chakra.span>
    </Flex>
  );
}
