import { useMemo, useState } from "react";
import { Box, chakra, Flex, Grid, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { DEAL_STATUSES, MAX_DEAL_LOST_REASON_LENGTH } from "@pingo/shared-types";
import {
  type Contact,
  TagChip,
  TagDot,
  type TagWithCount,
  tagColorToken,
  tagTint,
} from "@/modules/contacts";
import type {
  DealStatus,
  PipelineDetail,
  PipelineGroupWithPipelines,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { usePipelineDetail } from "@/modules/pipeline/presentation/hooks/usePipeline";
import { useCreateDeal } from "@/modules/pipeline/presentation/hooks/usePipelineDeals";
import { FormField } from "@/shared/components/forms/FormField";
import { FiCheck, FiPlus } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { useNotify } from "@/shared/hooks/useNotify";
import { ContactPicker } from "./ContactPicker";
import { PickerField, PickerOption } from "./PickerField";

/** The dot of each status: blue open, green won, red lost. */
const STATUS_COLORS: Record<DealStatus, string> = { OPEN: "blue", WON: "green", LOST: "red" };

interface DealCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The origin on the board, the one it goes in unless another is picked.
   *  Mount one modal per opening (`key`). */
  detail: PipelineDetail;
  /** Every origin, by group, to pick another one. */
  groups?: PipelineGroupWithPipelines[];
  /** The stage picked first ("+" of a column); Base when none. */
  initialStageId?: string;
  tags: TagWithCount[];
}

/** A contact of the base into an origin: which stage, which status (lost
 *  with a reason) and the deal's own tags, besides the contact's. Its size is
 *  fixed: nothing jumps as the form changes. */
export function DealCreateModal({
  isOpen,
  onClose,
  detail,
  groups = [],
  initialStageId,
  tags,
}: DealCreateModalProps) {
  const { t } = useTranslation("pipeline");
  const { showSuccess, showError } = useNotify();
  const [originId, setOriginId] = useState(detail.pipeline.id);
  const isHome = originId === detail.pipeline.id;
  const other = usePipelineDetail(isHome ? undefined : originId);
  const origin = isHome ? detail : other.data;
  const openStages = useMemo(
    () => origin?.stages.filter((stage) => stage.kind !== "EXIT") ?? [],
    [origin],
  );
  const [contact, setContact] = useState<Contact | null>(null);
  const [chosenStage, setChosenStage] = useState(initialStageId);
  // A stage of another origin is not offered: its first one then.
  const stage = openStages.find((item) => item.id === chosenStage) ?? openStages[0];
  const [status, setStatus] = useState<DealStatus>("OPEN");
  const [lostReason, setLostReason] = useState("");
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [showRequired, setShowRequired] = useState(false);
  const [openField, setOpenField] = useState<"origin" | "stage" | null>(null);
  const create = useCreateDeal(originId);

  const contactTagIds = new Set(contact?.tags.map((tag) => tag.id) ?? []);
  const ownTags = tags.filter((tag) => !contactTagIds.has(tag.id));
  const toggleTag = (id: string) =>
    setTagIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );

  const submit = () => {
    if (!contact) {
      setShowRequired(true);
      return;
    }
    if (!stage) return;
    create.mutate(
      {
        contactId: contact.id,
        stageId: stage.id,
        status,
        ...(status === "LOST" && lostReason.trim() ? { lostReason: lostReason.trim() } : {}),
        tagIds: tagIds.filter((id) => !contactTagIds.has(id)),
      },
      {
        onSuccess: () => {
          onClose();
          showSuccess(t("deals.create.done"));
        },
        onError: (error) => showError(error),
      },
    );
  };

  const groupOf = groups.find((group) => group.pipelines.some(({ id }) => id === originId));
  const originName = origin?.pipeline.name ?? groupOf?.pipelines.find(({ id }) => id === originId)?.name ?? "";
  const originGroup = origin?.group ?? groupOf;

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t("deals.create.title")}
      description={t("deals.create.description")}
      size="lg"
      height="min(640px, 88dvh)"
      primaryActionLabel={t("deals.create.submit")}
      primaryActionIcon={<FiPlus aria-hidden />}
      onPrimaryAction={submit}
      isPrimaryLoading={create.isPending}
      isPrimaryDisabled={!stage}
    >
      <Stack gap="5">
        <Stack gap="1.5">
          <ContactPicker
            pipelineId={originId}
            originName={originName}
            value={contact}
            onChange={(next) => {
              setContact(next);
              setShowRequired(false);
            }}
            isInvalid={showRequired}
          />
          {showRequired ? (
            <Text fontSize="xs" color="status.error.fg" role="alert">
              {t("deals.create.contactRequired")}
            </Text>
          ) : null}
        </Stack>
        <Grid templateColumns={{ base: "1fr", sm: "1fr 1fr" }} gap="4">
          <PickerField
            label={t("deals.create.origin")}
            open={openField === "origin"}
            onOpenChange={(open) => setOpenField(open ? "origin" : null)}
            isTall
            value={
              originGroup ? (
                <>
                  <GroupTile emoji={originGroup.emoji} color={originGroup.color} />
                  <Box minW={0}>
                    <Text fontSize="sm" fontWeight="semibold" color="text.primary" truncate>
                      {originName}
                    </Text>
                    <Text fontSize="xs" color="text.muted" truncate>
                      {originGroup.name}
                    </Text>
                  </Box>
                </>
              ) : null
            }
            data-cy="pipeline-deal-origin"
          >
            <Stack role="listbox" aria-label={t("deals.create.origin")} gap="2" p="1.5" maxH="320px" overflowY="auto">
              {groups.map((group) => (
                <Stack key={group.id} gap="0.5">
                  <Flex align="center" gap="2" px="3" pt="1.5" pb="0.5">
                    <Text fontSize="xs" fontWeight="medium" color="text.muted" truncate>
                      {group.emoji} {group.name}
                    </Text>
                  </Flex>
                  {group.pipelines.map((pipeline) => (
                    <PickerOption
                      key={pipeline.id}
                      isSelected={pipeline.id === originId}
                      onSelect={() => {
                        setOriginId(pipeline.id);
                        setOpenField(null);
                      }}
                    >
                      <Text flex="1" fontSize="sm" fontWeight="medium" color="text.primary" truncate>
                        {pipeline.name}
                      </Text>
                      {pipeline.id === originId ? <FiCheck aria-hidden /> : null}
                    </PickerOption>
                  ))}
                </Stack>
              ))}
            </Stack>
          </PickerField>
          <PickerField
            label={t("deals.create.stage")}
            open={openField === "stage"}
            onOpenChange={(open) => setOpenField(open ? "stage" : null)}
            isTall
            value={
              stage ? (
                <>
                  <TagDot color={stage.color} size="md" />
                  <Text fontSize="sm" fontWeight="semibold" color="text.primary" truncate>
                    {stage.name}
                  </Text>
                </>
              ) : (
                <Text fontSize="sm" color="text.muted">
                  …
                </Text>
              )
            }
            data-cy="pipeline-deal-stage"
          >
            <Stack role="listbox" aria-label={t("deals.create.stage")} gap="0.5" p="1.5" maxH="320px" overflowY="auto">
              {openStages.map((item) => (
                <PickerOption
                  key={item.id}
                  isSelected={item.id === stage?.id}
                  onSelect={() => {
                    setChosenStage(item.id);
                    setOpenField(null);
                  }}
                >
                  <TagDot color={item.color} size="md" />
                  <Text flex="1" fontSize="sm" fontWeight="medium" color="text.primary" truncate>
                    {item.name}
                  </Text>
                  {item.id === stage?.id ? <FiCheck aria-hidden /> : null}
                </PickerOption>
              ))}
            </Stack>
          </PickerField>
        </Grid>
        <Stack gap="1.5">
          <Text fontSize="sm" fontWeight="medium" color="text.secondary">
            {t("deals.create.status")}
          </Text>
          <SegmentedControl<DealStatus>
            value={status}
            onChange={setStatus}
            options={DEAL_STATUSES.map((value) => ({
              value,
              label: t(`deals.create.statusOption.${value}`),
              icon: <StatusDot color={STATUS_COLORS[value]} />,
            }))}
            ariaLabel={t("deals.create.status")}
            isFitted
          />
          <Text fontSize="xs" color="text.muted">
            {t(`deals.create.statusHint.${status}`)}
          </Text>
        </Stack>
        {status === "LOST" ? (
          <FormField
            label={t("deals.close.reason")}
            value={lostReason}
            onChange={setLostReason}
            placeholder={t("deals.close.reasonPlaceholder")}
            maxLength={MAX_DEAL_LOST_REASON_LENGTH}
            autoComplete="off"
          />
        ) : null}
        <Stack gap="2">
          <Text fontSize="sm" fontWeight="medium" color="text.secondary">
            {t("deals.create.tags")}
          </Text>
          {contact && contact.tags.length > 0 ? (
            <Flex align="center" gap="1.5" wrap="wrap" data-cy="pipeline-deal-contact-tags">
              <Text fontSize="sm" color="text.muted" me="1">
                {t("deals.create.contactTags")}
              </Text>
              {contact.tags.map((tag) => (
                <TagChip key={tag.id} label={tag.label} color={tag.color} />
              ))}
            </Flex>
          ) : null}
          {ownTags.length > 0 ? (
            <Flex gap="2" wrap="wrap" role="group" aria-label={t("deals.create.tags")}>
              {ownTags.map((tag) => {
                const isOn = tagIds.includes(tag.id);
                return (
                  <chakra.button
                    key={tag.id}
                    type="button"
                    aria-pressed={isOn}
                    display="flex"
                    alignItems="center"
                    gap="2"
                    h="9"
                    px="3.5"
                    borderRadius="lg"
                    borderWidth="1px"
                    borderColor={isOn ? tagColorToken(tag.color) : "border.default"}
                    bg={isOn ? tagTint(tag.color) : "bg.surface"}
                    fontSize="sm"
                    fontWeight="medium"
                    color="text.primary"
                    transition="border-color 0.15s, background-color 0.15s"
                    _hover={{ borderColor: isOn ? tagColorToken(tag.color) : "border.strong" }}
                    _focusVisible={{ outline: "2px solid", outlineColor: "border.focus" }}
                    onClick={() => toggleTag(tag.id)}
                  >
                    <TagDot color={tag.color} />
                    {tag.label}
                  </chakra.button>
                );
              })}
            </Flex>
          ) : null}
          <Text fontSize="xs" color="text.muted">
            {t("deals.create.tagsHint")}
          </Text>
        </Stack>
      </Stack>
    </AppModal>
  );
}

function GroupTile({ emoji, color }: { emoji: string; color: string }) {
  return (
    <Flex
      aria-hidden
      align="center"
      justify="center"
      flexShrink={0}
      boxSize="8"
      borderRadius="lg"
      bg={tagTint(color)}
      borderWidth="1px"
      borderColor="border.subtle"
      fontSize="sm"
      lineHeight="1"
    >
      {emoji}
    </Flex>
  );
}

function StatusDot({ color }: { color: string }) {
  return (
    <Box
      as="span"
      display="inline-block"
      boxSize="2"
      borderRadius="full"
      bg={tagColorToken(color)}
      outline="2.5px solid"
      outlineColor={tagTint(color)}
    />
  );
}
