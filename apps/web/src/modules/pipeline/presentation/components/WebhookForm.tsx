import { type FormEvent, useMemo, useState } from "react";
import {
  Box,
  Button,
  chakra,
  Flex,
  Grid,
  Icon,
  IconButton,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  PIPELINE_WEBHOOK_FIELDS,
  PIPELINE_WEBHOOK_LIMITS,
  PIPELINE_WEBHOOK_MODES,
} from "@pingo/shared-types";
import { Switch } from "@/components/ui/switch";
import { TagDot, TagPicker, type TagWithCount } from "@/modules/contacts";
import type {
  PipelineDetail,
  PipelineGroupWithPipelines,
  PipelineWebhookField,
  PipelineWebhookMode,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { usePipelineDetail } from "@/modules/pipeline/presentation/hooks/usePipeline";
import {
  defaultStageId,
  hasProblems,
  nextFreeField,
  type WebhookDraft,
  webhookDraftProblems,
} from "@/modules/pipeline/presentation/utils/pipelineWebhooks";
import { FormField } from "@/shared/components/forms/FormField";
import {
  FiArrowRight,
  FiCheck,
  FiKanban,
  FiPlus,
  FiSparkles,
  FiTrash2,
  FiUser,
  type IconType,
} from "@/shared/components/icons";
import { WEBHOOK_FIELD_ICONS } from "@/modules/pipeline/presentation/utils/webhookDisplay";
import { PickerField, PickerOption } from "./PickerField";
import { GlyphTile } from "./WebhookParts";

const MODE_ICONS: Record<PipelineWebhookMode, IconType> = {
  CONTACT: FiUser,
  CONTACT_AND_DEAL: FiKanban,
};

interface WebhookFormProps {
  /** The `<form id>` the modal's primary button submits. */
  formId: string;
  isEditing: boolean;
  initial: WebhookDraft;
  /** The origin on the board: its stages are known already. */
  detail: PipelineDetail;
  groups: PipelineGroupWithPipelines[];
  tags: TagWithCount[];
  /** A draft with no problem, and the stage its deals enter. */
  onSubmit: (draft: WebhookDraft, stageId: string | null) => void;
}

/** A webhook to create or edit: its name, what it makes (a contact, or a
 *  contact and a deal in a stage), the JSON keys of each field, the tags,
 *  reusing a contact and the optional token. */
export function WebhookForm({
  formId,
  isEditing,
  initial,
  detail,
  groups,
  tags,
  onSubmit,
}: WebhookFormProps) {
  const { t } = useTranslation("pipeline");
  const [draft, setDraft] = useState(initial);
  const [showErrors, setShowErrors] = useState(false);
  const [openPicker, setOpenPicker] = useState<string | null>(null);
  const isHome = draft.pipelineId === detail.pipeline.id;
  const other = usePipelineDetail(isHome ? undefined : draft.pipelineId);
  const origin = isHome ? detail : other.data;
  const openStages = useMemo(
    () => origin?.stages.filter((stage) => stage.kind !== "EXIT") ?? [],
    [origin],
  );
  // A stage of another origin (or one deleted) is not offered: the origin's
  // first after Base then.
  const stage =
    openStages.find((item) => item.id === draft.stageId) ??
    openStages.find((item) => item.id === defaultStageId(openStages));
  const isDeal = draft.mode === "CONTACT_AND_DEAL";
  const problems = webhookDraftProblems(draft, stage?.id ?? null);
  const tagsById = useMemo(
    () => new Map(tags.map((tag) => [tag.id, tag])),
    [tags],
  );

  const set = <K extends keyof WebhookDraft>(key: K, value: WebhookDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (hasProblems(problems)) {
      setShowErrors(true);
      return;
    }
    onSubmit(draft, isDeal ? (stage?.id ?? null) : null);
  };

  const setRow = (
    rowId: number,
    patch: { key?: string; field?: PipelineWebhookField },
  ) =>
    set(
      "rows",
      draft.rows.map((row) =>
        row.rowId === rowId ? { ...row, ...patch } : row,
      ),
    );
  const addRow = () => {
    const field = nextFreeField(draft.rows);
    if (!field) return;
    const rowId = Math.max(-1, ...draft.rows.map((row) => row.rowId)) + 1;
    set("rows", [...draft.rows, { rowId, key: "", field }]);
  };

  const groupOf = groups.find((group) =>
    group.pipelines.some(({ id }) => id === draft.pipelineId),
  );
  const pipelineName =
    origin?.pipeline.name ??
    groupOf?.pipelines.find(({ id }) => id === draft.pipelineId)?.name ??
    "";
  const groupName = origin?.group.name ?? groupOf?.name ?? "";
  const tagList = (ids: string[]) =>
    ids
      .map((id) => tagsById.get(id)?.label)
      .filter((label): label is string => Boolean(label))
      .join(", ");
  const withTags = (ids: string[]) => {
    const list = tagList(ids);
    return list ? t("webhooks.form.summary.with", { tags: list }) : "";
  };
  const summary = isDeal
    ? t("webhooks.form.summary.deal", {
        tags: withTags(draft.contactTagIds),
        place: [groupName, pipelineName, stage?.name ?? ""]
          .filter(Boolean)
          .join(" › "),
        dealTags: withTags(draft.dealTagIds),
      })
    : t("webhooks.form.summary.contact", {
        tags: withTags(draft.contactTagIds),
      });

  return (
    <chakra.form
      id={formId}
      onSubmit={submit}
      noValidate
      data-cy="pipeline-webhook-form"
    >
      <Stack gap="5">
        <Text fontSize="md" fontWeight="semibold" color="text.primary">
          {t(isEditing ? "webhooks.form.editTitle" : "webhooks.form.newTitle")}
        </Text>
        <FormField
          label={t("webhooks.form.name")}
          required
          value={draft.name}
          onChange={(value) => set("name", value)}
          placeholder={t("webhooks.form.namePlaceholder")}
          maxLength={PIPELINE_WEBHOOK_LIMITS.nameMax}
          error={showErrors && problems.name ? t(problems.name) : undefined}
          data-cy="pipeline-webhook-name"
        />

        <Stack gap="1.5">
          <Text
            id={`${formId}-mode`}
            fontSize="sm"
            fontWeight="medium"
            color="text.secondary"
          >
            {t("webhooks.form.mode")}
          </Text>
          <Grid
            role="radiogroup"
            aria-labelledby={`${formId}-mode`}
            templateColumns={{ base: "1fr", sm: "1fr 1fr" }}
            gap="3"
          >
            {PIPELINE_WEBHOOK_MODES.map((mode) => (
              <ModeCard
                key={mode}
                icon={MODE_ICONS[mode]}
                title={t(`webhooks.form.modes.${mode}.title`)}
                hint={t(`webhooks.form.modes.${mode}.hint`)}
                isSelected={draft.mode === mode}
                onSelect={() => set("mode", mode)}
                dataCy={`pipeline-webhook-mode-${mode}`}
              />
            ))}
          </Grid>
        </Stack>

        {isDeal ? (
          <Grid templateColumns={{ base: "1fr", sm: "1fr 1fr" }} gap="4">
            <PickerField
              label={t("webhooks.form.pipeline")}
              open={openPicker === "pipeline"}
              onOpenChange={(open) => setOpenPicker(open ? "pipeline" : null)}
              value={
                <>
                  <Icon boxSize="4" color="text.muted" aria-hidden>
                    <FiKanban />
                  </Icon>
                  <Text
                    fontSize="sm"
                    fontWeight="medium"
                    color="text.primary"
                    truncate
                  >
                    {groupName} › {pipelineName}
                  </Text>
                </>
              }
              data-cy="pipeline-webhook-pipeline"
            >
              <Stack
                role="listbox"
                aria-label={t("webhooks.form.pipeline")}
                gap="2"
                p="1.5"
                maxH="280px"
                overflowY="auto"
              >
                {groups.map((group) => (
                  <Stack key={group.id} gap="0.5">
                    <Text
                      fontSize="xs"
                      fontWeight="medium"
                      color="text.muted"
                      px="3"
                      pt="1.5"
                      truncate
                    >
                      {group.emoji} {group.name}
                    </Text>
                    {group.pipelines.map((pipeline) => (
                      <PickerOption
                        key={pipeline.id}
                        isSelected={pipeline.id === draft.pipelineId}
                        onSelect={() => {
                          set("pipelineId", pipeline.id);
                          setOpenPicker(null);
                        }}
                      >
                        <Text
                          flex="1"
                          fontSize="sm"
                          fontWeight="medium"
                          color="text.primary"
                          truncate
                        >
                          {pipeline.name}
                        </Text>
                        {pipeline.id === draft.pipelineId ? (
                          <FiCheck aria-hidden />
                        ) : null}
                      </PickerOption>
                    ))}
                  </Stack>
                ))}
              </Stack>
            </PickerField>
            <Stack gap="1">
              <PickerField
                label={t("webhooks.form.stage")}
                open={openPicker === "stage"}
                onOpenChange={(open) => setOpenPicker(open ? "stage" : null)}
                isInvalid={showErrors && Boolean(problems.stage)}
                value={
                  stage ? (
                    <>
                      <TagDot color={stage.color} />
                      <Text
                        fontSize="sm"
                        fontWeight="medium"
                        color="text.primary"
                        truncate
                      >
                        {stage.name}
                      </Text>
                    </>
                  ) : (
                    <Text fontSize="sm" color="text.muted">
                      {t("webhooks.form.stagePlaceholder")}
                    </Text>
                  )
                }
                data-cy="pipeline-webhook-stage"
              >
                <Stack
                  role="listbox"
                  aria-label={t("webhooks.form.stage")}
                  gap="0.5"
                  p="1.5"
                  maxH="280px"
                  overflowY="auto"
                >
                  {openStages.map((item) => (
                    <PickerOption
                      key={item.id}
                      isSelected={item.id === stage?.id}
                      onSelect={() => {
                        set("stageId", item.id);
                        setOpenPicker(null);
                      }}
                    >
                      <TagDot color={item.color} />
                      <Text
                        flex="1"
                        fontSize="sm"
                        fontWeight="medium"
                        color="text.primary"
                        truncate
                      >
                        {item.name}
                      </Text>
                      {item.id === stage?.id ? <FiCheck aria-hidden /> : null}
                    </PickerOption>
                  ))}
                </Stack>
              </PickerField>
              {showErrors && problems.stage ? (
                <Text fontSize="xs" color="status.error.fg" role="alert">
                  {t(problems.stage)}
                </Text>
              ) : null}
            </Stack>
          </Grid>
        ) : null}

        <Stack gap="2">
          <Flex align="baseline" gap="2" wrap="wrap">
            <Text fontSize="sm" fontWeight="medium" color="text.secondary">
              {t("webhooks.form.mapping")}
            </Text>
            <Text fontSize="xs" color="text.muted">
              {t("webhooks.form.mappingHint")}
            </Text>
          </Flex>
          {draft.rows.map((row, index) => {
            const n = String(index + 1);
            const used = new Set(
              draft.rows
                .filter((other) => other.rowId !== row.rowId)
                .map((other) => other.field),
            );
            return (
              <Flex
                key={row.rowId}
                align="flex-start"
                gap="2"
                data-cy="pipeline-webhook-row"
              >
                <Box flex="1" minW={0}>
                  <FormField
                    aria-label={t("webhooks.form.keyLabel", { n })}
                    value={row.key}
                    onChange={(key) => setRow(row.rowId, { key })}
                    textStyle="mono"
                    fontSize="sm"
                    maxLength={PIPELINE_WEBHOOK_LIMITS.keyMax}
                    error={
                      showErrors && problems.rowIds.includes(row.rowId)
                        ? t("webhooks.form.errors.key")
                        : undefined
                    }
                    data-cy="pipeline-webhook-key"
                  />
                </Box>
                <Flex h="10" align="center" flexShrink={0}>
                  <Icon boxSize="3.5" color="text.muted" aria-hidden>
                    <FiArrowRight />
                  </Icon>
                </Flex>
                <Box flex="1" minW={0}>
                  <PickerField
                    label={t("webhooks.form.fieldLabel", { n })}
                    isLabelHidden
                    open={openPicker === `row-${row.rowId}`}
                    onOpenChange={(open) =>
                      setOpenPicker(open ? `row-${row.rowId}` : null)
                    }
                    value={<FieldChoice field={row.field} />}
                    data-cy="pipeline-webhook-field"
                  >
                    <Stack
                      role="listbox"
                      aria-label={t("webhooks.form.fieldLabel", { n })}
                      gap="0.5"
                      p="1.5"
                    >
                      {PIPELINE_WEBHOOK_FIELDS.map((field) => {
                        const isUsed = used.has(field);
                        return (
                          <PickerOption
                            key={field}
                            isSelected={field === row.field}
                            isDisabled={isUsed}
                            onSelect={() => {
                              setRow(row.rowId, { field });
                              setOpenPicker(null);
                            }}
                          >
                            <Box flex="1" minW={0} opacity={isUsed ? 0.55 : 1}>
                              <FieldChoice field={field} />
                            </Box>
                            {isUsed ? (
                              <Text fontSize="xs" color="text.muted">
                                {t("webhooks.form.inUse")}
                              </Text>
                            ) : field === row.field ? (
                              <FiCheck aria-hidden />
                            ) : null}
                          </PickerOption>
                        );
                      })}
                    </Stack>
                  </PickerField>
                </Box>
                <Flex h="10" align="center" flexShrink={0}>
                  <IconButton
                    aria-label={t("webhooks.form.removeRow", { n })}
                    variant="ghost"
                    size="sm"
                    color="text.muted"
                    disabled={draft.rows.length === 1}
                    onClick={() =>
                      set(
                        "rows",
                        draft.rows.filter((other) => other.rowId !== row.rowId),
                      )
                    }
                    data-cy="pipeline-webhook-remove-row"
                  >
                    <FiTrash2 />
                  </IconButton>
                </Flex>
              </Flex>
            );
          })}
          {nextFreeField(draft.rows) ? (
            <Button
              alignSelf="flex-start"
              size="xs"
              variant="ghost"
              onClick={addRow}
              data-cy="pipeline-webhook-add-row"
            >
              <FiPlus aria-hidden />
              {t("webhooks.form.addRow")}
            </Button>
          ) : null}
          {showErrors && problems.fields ? (
            <Text fontSize="xs" color="status.error.fg" role="alert">
              {t(problems.fields)}
            </Text>
          ) : null}
        </Stack>

        <TagPicker
          label={t("webhooks.form.contactTags")}
          placeholder={t("webhooks.form.contactTagsPlaceholder")}
          value={draft.contactTagIds}
          onChange={(ids) =>
            set("contactTagIds", ids.slice(0, PIPELINE_WEBHOOK_LIMITS.tagsMax))
          }
          known={tags}
          data-cy="pipeline-webhook-contact-tags"
        />
        {isDeal ? (
          <TagPicker
            label={t("webhooks.form.dealTags")}
            placeholder={t("webhooks.form.dealTagsPlaceholder")}
            value={draft.dealTagIds}
            onChange={(ids) =>
              set("dealTagIds", ids.slice(0, PIPELINE_WEBHOOK_LIMITS.tagsMax))
            }
            known={tags}
            data-cy="pipeline-webhook-deal-tags"
          />
        ) : null}

        <Stack gap="2">
          <SwitchRow
            title={t("webhooks.form.reuse")}
            hint={t("webhooks.form.reuseHint")}
            checked={draft.reuseContact}
            onChange={(checked) => set("reuseContact", checked)}
            dataCy="pipeline-webhook-reuse"
          />
          <SwitchRow
            title={t("webhooks.form.token")}
            hint={t("webhooks.form.tokenHint")}
            checked={draft.requireToken}
            onChange={(checked) => set("requireToken", checked)}
            dataCy="pipeline-webhook-token"
          />
        </Stack>

        <Flex
          align="flex-start"
          gap="2.5"
          p="3"
          borderRadius="lg"
          borderWidth="1px"
          borderColor="status.info.border"
          bg="status.info.bg"
          data-cy="pipeline-webhook-summary"
        >
          <Icon boxSize="3.5" mt="0.5" color="status.info.fg" aria-hidden>
            <FiSparkles />
          </Icon>
          <Text fontSize="xs" color="text.primary">
            {summary}
          </Text>
        </Flex>
      </Stack>
    </chakra.form>
  );
}

function FieldChoice({ field }: { field: PipelineWebhookField }) {
  const { t } = useTranslation("pipeline");
  return (
    <Flex align="center" gap="2" minW={0}>
      <GlyphTile icon={WEBHOOK_FIELD_ICONS[field]} />
      <Text fontSize="sm" fontWeight="medium" color="text.primary" truncate>
        {t(`webhooks.fields.${field}`)}
      </Text>
    </Flex>
  );
}

interface ModeCardProps {
  icon: IconType;
  title: string;
  hint: string;
  isSelected: boolean;
  onSelect: () => void;
  dataCy: string;
}

function ModeCard({
  icon,
  title,
  hint,
  isSelected,
  onSelect,
  dataCy,
}: ModeCardProps) {
  return (
    <chakra.button
      type="button"
      role="radio"
      aria-checked={isSelected}
      onClick={onSelect}
      display="flex"
      alignItems="center"
      gap="3"
      p="3"
      textAlign="start"
      borderRadius="xl"
      borderWidth="1px"
      borderColor={isSelected ? "border.brand" : "border.default"}
      bg={isSelected ? "brand.subtle" : "bg.surface"}
      boxShadow={isSelected ? "0 0 0 3px {colors.brand.muted}" : undefined}
      transition="border-color 0.15s, box-shadow 0.15s"
      _hover={{ borderColor: isSelected ? "border.brand" : "border.strong" }}
      _focusVisible={{
        outline: "2px solid",
        outlineColor: "border.focus",
        outlineOffset: "1px",
      }}
      data-cy={dataCy}
    >
      <GlyphTile icon={icon} isMuted={!isSelected} />
      <Stack gap="0" flex="1" minW={0}>
        <Text fontSize="sm" fontWeight="semibold" color="text.primary">
          {title}
        </Text>
        <Text fontSize="xs" color="text.muted">
          {hint}
        </Text>
      </Stack>
      <Box
        aria-hidden
        boxSize="4"
        flexShrink={0}
        borderRadius="full"
        borderWidth={isSelected ? "4.5px" : "1.5px"}
        borderColor={isSelected ? "border.brand" : "border.strong"}
        bg="bg.surface"
      />
    </chakra.button>
  );
}

interface SwitchRowProps {
  title: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  dataCy: string;
}

function SwitchRow({ title, hint, checked, onChange, dataCy }: SwitchRowProps) {
  return (
    <Flex
      align="center"
      gap="4"
      px="3.5"
      py="3"
      borderRadius="lg"
      borderWidth="1px"
      borderColor="border.subtle"
      bg="bg.subtle"
    >
      <Stack gap="0.5" flex="1" minW={0}>
        <Text fontSize="sm" fontWeight="semibold" color="text.primary">
          {title}
        </Text>
        <Text fontSize="xs" color="text.muted">
          {hint}
        </Text>
      </Stack>
      <Switch
        size="sm"
        checked={checked}
        onCheckedChange={({ checked: next }) => onChange(next)}
        inputProps={{ "aria-label": title }}
        data-cy={dataCy}
      />
    </Flex>
  );
}
