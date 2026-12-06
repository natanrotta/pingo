import { useState } from "react";
import { Box, Button, Flex, Skeleton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { DEAL_STATUSES } from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import { TagChip, TagDot, TagPicker, type TagWithCount } from "@/modules/contacts";
import type {
  DealCard,
  DealStatus,
  PipelineStage,
} from "@/modules/pipeline/domain/entities/Pipeline";
import {
  useDeal,
  useSetDealTags,
} from "@/modules/pipeline/presentation/hooks/usePipelineDeals";
import {
  daysInStage,
  STAGE_AGE_COLORS,
  stageAgeTone,
} from "@/modules/pipeline/presentation/utils/dealCard";
import { FiTrash2, FiUser } from "@/shared/components/icons";
import { SelectField } from "@/shared/components/forms/SelectField";
import { AppDrawer } from "@/shared/components/ui/AppDrawer";
import { InfoRow } from "@/shared/components/ui/InfoRow";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { formatDateTime } from "@/shared/utils/date";
import { formatPhoneDisplay } from "@/shared/utils/phone";
import { ContactAvatar } from "./ContactAvatar";
import { DealFields } from "./DealFields";

interface DealDrawerProps {
  /** The deal shown; null keeps the drawer closed. */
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

/** A deal beside the board: its status, its stage and how long it is there,
 *  the contact's tags (read only) and its own, the e-mail and phone. */
export function DealDrawer({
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
}: DealDrawerProps) {
  const { t } = useTranslation("pipeline");
  const query = useDeal(pipelineId, dealId);
  const setTags = useSetDealTags(pipelineId);
  const deal = query.data;
  // The tags as last chosen here, ahead of the answers: a second change
  // starts from the first, not from the deal as last read.
  const [chosen, setChosen] = useState<{ dealId: string; tagIds: string[] } | null>(null);
  const dealTagIds =
    deal && chosen?.dealId === deal.id
      ? chosen.tagIds
      : (deal?.dealTags.map((tag) => tag.id) ?? []);
  const changeTags = (tagIds: string[]) => {
    if (!deal) return;
    setChosen({ dealId: deal.id, tagIds });
    setTags.mutate(
      { id: deal.id, tagIds },
      // The last change answered: the deal as read has it (or says why not).
      { onSettled: () => setChosen((current) => (current?.tagIds === tagIds ? null : current)) },
    );
  };
  const stage = deal ? stages.find((item) => item.id === deal.stageId) : undefined;

  const changeStatus = (status: DealStatus) => {
    if (!deal || status === deal.status) return;
    if (status === "OPEN") onReopen(deal);
    else onCloseDeal(deal, status);
  };

  const renderBody = () => {
    if (query.isError) {
      const isGone = query.error instanceof AppError && query.error.statusCode === 404;
      return (
        <Stack gap="2" align="flex-start">
          <Text fontSize="sm" color="text.muted">
            {t(isGone ? "deals.drawer.notFound" : "deals.drawer.loadError")}
          </Text>
          {isGone ? null : (
            <Button size="xs" variant="outline" onClick={() => void query.refetch()}>
              {t("error.retry")}
            </Button>
          )}
        </Stack>
      );
    }
    if (!deal) {
      return (
        <Stack gap="3" aria-hidden>
          <Skeleton h="10" />
          <Skeleton h="8" />
          <Skeleton h="16" />
        </Stack>
      );
    }
    const days = daysInStage(deal.stageEnteredAt, now);
    return (
      <Stack gap="5" data-cy="pipeline-deal-drawer">
        <Flex align="center" gap="3" minW={0}>
          <ContactAvatar name={deal.contact.name} size="lg" />
          <Text fontSize="md" fontWeight="semibold" truncate>
            {deal.contact.name}
          </Text>
        </Flex>
        <Stack gap="1.5">
          <Text fontSize="xs" color="text.muted">
            {t("deals.drawer.status")}
          </Text>
          <SegmentedControl<DealStatus>
            value={deal.status}
            onChange={changeStatus}
            options={DEAL_STATUSES.map((value) => ({
              value,
              label: t(`deals.status.${value}`),
            }))}
            ariaLabel={t("deals.drawer.status")}
            isFitted
          />
          {deal.status === "LOST" && deal.lostReason ? (
            <Text fontSize="sm" color="text.secondary">
              {t("deals.drawer.lostReason")}: {deal.lostReason}
            </Text>
          ) : null}
        </Stack>
        <Stack gap="1">
          <Text fontSize="xs" color="text.muted">
            {t("deals.drawer.stage")}
          </Text>
          {deal.status === "OPEN" ? (
            <SelectField
              aria-label={t("deals.drawer.stage")}
              value={deal.stageId}
              onChange={(stageId) => {
                if (stageId !== deal.stageId) onMoveStage(deal, stageId);
              }}
              options={stages
                .filter((item) => item.kind !== "EXIT")
                .map((item) => ({ value: item.id, label: item.name }))}
            />
          ) : (
            <Flex align="center" gap="2">
              {stage ? <TagDot color={stage.color} /> : null}
              <Text fontSize="sm" fontWeight="medium">
                {stage?.name ?? ""}
              </Text>
            </Flex>
          )}
          <Text fontSize="xs" color={STAGE_AGE_COLORS[stageAgeTone(days)]} data-cy="pipeline-deal-since">
            {t("deals.ageLabel", { count: days })} ·{" "}
            {t("deals.drawer.since", { date: formatDateTime(deal.stageEnteredAt) })}
          </Text>
        </Stack>
        <Stack gap="1.5">
          <Text fontSize="xs" color="text.muted">
            {t("deals.drawer.contactTags")}
          </Text>
          {deal.contactTags.length > 0 ? (
            <Flex gap="1" wrap="wrap">
              {deal.contactTags.map((tag) => (
                <TagChip key={tag.id} label={tag.label} color={tag.color} />
              ))}
            </Flex>
          ) : (
            <Text fontSize="sm" color="text.muted">
              {t("deals.drawer.none")}
            </Text>
          )}
        </Stack>
        <DealFields key={deal.id} deal={deal} pipelineId={pipelineId} />
        <TagPicker
          known={tags}
          value={dealTagIds}
          onChange={changeTags}
          label={t("deals.drawer.dealTags")}
          placeholder={t("deals.tagsPlaceholder")}
          data-cy="pipeline-drawer-tags"
        />
        <Stack gap="2">
          {deal.contact.email ? (
            <InfoRow label={t("deals.drawer.email")} value={deal.contact.email} />
          ) : null}
          {deal.contact.phone ? (
            <InfoRow
              label={t("deals.drawer.phone")}
              value={formatPhoneDisplay(deal.contact.phone)}
            />
          ) : null}
        </Stack>
      </Stack>
    );
  };

  return (
    <AppDrawer
      isOpen={dealId !== null}
      onClose={onClose}
      title={t("deals.drawer.title")}
      size="sm"
      footer={
        deal ? (
          <Flex gap="2" justify="space-between" w="full">
            <Button size="sm" variant="outline" onClick={() => onViewContact(deal.contact.id)}>
              <FiUser aria-hidden />
              {t("deals.drawer.viewContact")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              color="status.error.fg"
              onClick={() => onRemove(deal)}
              data-cy="pipeline-deal-remove"
            >
              <FiTrash2 aria-hidden />
              {t("deals.drawer.remove")}
            </Button>
          </Flex>
        ) : undefined
      }
    >
      <Box>{renderBody()}</Box>
    </AppDrawer>
  );
}
