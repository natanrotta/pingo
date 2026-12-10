import type { ReactNode } from "react";
import { chakra, Flex, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  DEAL_STATUSES,
  MAX_DEAL_DESCRIPTION_LENGTH,
  MAX_DEAL_VALUE_CENTS,
  type AgentRefDTO,
} from "@pingo/shared-types";
import { TagSelect, type TagWithCount } from "@/modules/contacts";
import type {
  DealCard,
  DealStatus,
  LostReason,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { DealAgentBanner } from "@/modules/pipeline/presentation/components/DealAgentBanner";
import { DealAssigneeField } from "@/modules/pipeline/presentation/components/DealAssigneeField";
import { LostReasonSelect } from "@/modules/pipeline/presentation/components/LostReasonSelect";
import {
  daysInStage,
  STAGE_AGE_COLORS,
  stageAgeTone,
} from "@/modules/pipeline/presentation/utils/dealCard";
import type { DealDraft } from "@/modules/pipeline/presentation/utils/dealDraft";
import { MoneyField } from "@/shared/components/forms/MoneyField";
import { RichTextField } from "@/shared/components/forms/RichTextField";
import { SelectField } from "@/shared/components/forms/SelectField";
import { formatDateTime } from "@/shared/utils/date";

interface DealFieldsTabProps {
  deal: DealCard;
  pipelineId: string;
  form: DealDraft;
  onChange: <K extends keyof DealDraft>(field: K, value: DealDraft[K]) => void;
  /** The stages the deal may go to from where it is. */
  stageOptions: { value: string; label: string }[];
  tags: TagWithCount[];
  /** The agents a deal can go to (the active ones). */
  agents: readonly AgentRefDTO[];
  /** The reason picked here, while the deal is lost (`null`: unchanged). */
  lostReason: LostReason | null;
  onLostReasonChange: (reason: LostReason) => void;
  now: number;
}

/**
 * The deal's own tab: status and stage, value and assignee two by two (and
 * the agent that holds it, when one does), then the tags, the description
 * and the read-only facts.
 */
export function DealFieldsTab({
  deal,
  pipelineId,
  form,
  onChange,
  stageOptions,
  tags,
  agents,
  lostReason,
  onLostReasonChange,
  now,
}: DealFieldsTabProps) {
  const { t } = useTranslation("pipeline");
  const isClosed = deal.status !== "OPEN";
  const days = daysInStage(deal.stageEnteredAt, now);

  return (
    <Stack gap="4">
      <SimpleGrid columns={{ base: 1, md: 2 }} gap="4">
        <SelectField
          label={t("deals.modal.status")}
          value={form.status}
          onChange={(value) => {
            const status = value as DealStatus;
            onChange("status", status);
            // Won or lost lives in Concluído; open again, it goes back to
            // where it came from unless a stage is picked.
            if (status !== "OPEN") onChange("stageId", deal.stageId);
          }}
          options={DEAL_STATUSES.map((value) => ({
            value,
            label: t(`deals.status.${value}`),
          }))}
          data-cy="pipeline-deal-status"
        />
        <SelectField
          label={t("deals.modal.stage")}
          value={form.stageId}
          onChange={(stageId) => {
            onChange("stageId", stageId);
            // A closed deal taken out of Concluído opens again there.
            if (isClosed) {
              onChange(
                "status",
                stageId === deal.stageId ? deal.status : "OPEN",
              );
            }
          }}
          options={stageOptions}
          // An open deal being closed goes to Concluído, nowhere else.
          isDisabled={!isClosed && form.status !== "OPEN"}
          data-cy="pipeline-deal-stage"
        />
        <MoneyField
          label={t("deals.fields.value")}
          value={form.valueCents}
          onChange={(cents) => onChange("valueCents", cents)}
          max={MAX_DEAL_VALUE_CENTS}
          data-cy="pipeline-deal-value"
        />
        <DealAssigneeField
          deal={deal}
          pipelineId={pipelineId}
          agents={agents}
        />
        {/* A lost deal says why, and the reason can be changed here; one
            marked lost now picks it in the confirmation that follows. */}
        {deal.status === "LOST" && form.status === "LOST" ? (
          <LostReasonSelect
            value={
              lostReason ??
              (deal.lostReason
                ? { id: "", label: deal.lostReason }
                : null)
            }
            onChange={onLostReasonChange}
          />
        ) : null}
      </SimpleGrid>
      <DealAgentBanner deal={deal} pipelineId={pipelineId} />
      <TagSelect
        tags={tags}
        value={form.tagIds}
        onChange={(tagIds) => onChange("tagIds", tagIds)}
        label={t("deals.modal.dealTags")}
        placeholder={t("deals.tagsPlaceholder")}
      />
      <RichTextField
        label={t("deals.fields.description")}
        placeholder={t("deals.fields.descriptionPlaceholder")}
        value={form.description}
        onChange={(description) => onChange("description", description)}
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
            {t("deals.modal.since", {
              date: formatDateTime(deal.stageEnteredAt),
            })}
          </chakra.span>
        </Detail>
      </Flex>
    </Stack>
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
