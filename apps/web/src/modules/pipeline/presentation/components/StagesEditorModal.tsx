import { useState } from "react";
import { Box, Flex, IconButton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { MAX_STAGE_NAME_LENGTH, MAX_STAGES_PER_PIPELINE, type TagColor } from "@pingo/shared-types";
import { TagColorPicker, TagDot } from "@/modules/contacts";
import type { PipelineDetail } from "@/modules/pipeline/domain/entities/Pipeline";
import { useSavePipelineStages } from "@/modules/pipeline/presentation/hooks/usePipeline";
import {
  addStageAfter,
  canAddStage,
  type DraftStage,
  draftFrom,
  isDraftValid,
  moveStage,
  removeStage,
  toSaveInput,
  updateStage,
} from "@/modules/pipeline/presentation/utils/stagesDraft";
import { FormField } from "@/shared/components/forms/FormField";
import {
  FiCheck,
  FiChevronLeft,
  FiChevronRight,
  FiPlus,
  FiTrash2,
  FiX,
} from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { useNotify } from "@/shared/hooks/useNotify";

const COLUMN_WIDTH = "220px";
const NEW_STAGE_COLOR: TagColor = "blue";

interface StagesEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The origin as the board has it. Mount one modal per opening (`key`):
   *  the editor starts from it. */
  detail: PipelineDetail;
}

/** The stages of an origin side by side: Base and Concluído fixed at the
 *  ends, every other one with its name, color, ‹ › to move and a bin; "+"
 *  between two adds one there. Nothing is saved before "Salvar". */
export function StagesEditorModal({ isOpen, onClose, detail }: StagesEditorModalProps) {
  const { t } = useTranslation("pipeline");
  const { showError, showSuccess } = useNotify();
  const [draft, setDraft] = useState<DraftStage[]>(() => draftFrom(detail.stages));
  const [pendingRemove, setPendingRemove] = useState<DraftStage | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const save = useSavePipelineStages();
  const entry = detail.stages.find((stage) => stage.kind === "ENTRY");
  const exit = detail.stages.find((stage) => stage.kind === "EXIT");
  const isFull = !canAddStage(draft);
  const isDirty =
    JSON.stringify(toSaveInput(draft)) !== JSON.stringify(toSaveInput(draftFrom(detail.stages)));

  const close = () => {
    if (isDirty && !save.isPending) setConfirmDiscard(true);
    else onClose();
  };

  const add = (index: number) =>
    setDraft((current) =>
      addStageAfter(current, index, { name: t("stages.newName"), color: NEW_STAGE_COLOR }),
    );

  const remove = (stage: DraftStage) => {
    if (stage.dealCount > 0) setPendingRemove(stage);
    else setDraft((current) => removeStage(current, stage.key));
  };

  const submit = () =>
    save.mutate(
      { id: detail.pipeline.id, input: { stages: toSaveInput(draft) } },
      {
        onSuccess: () => {
          onClose();
          showSuccess(t("stages.saved"));
        },
        onError: (error) => showError(error),
      },
    );

  const insert = (index: number) => (
    <Flex align="center" flexShrink={0}>
      <IconButton
        aria-label={t("stages.addHere")}
        size="xs"
        variant="ghost"
        borderRadius="full"
        disabled={isFull}
        onClick={() => add(index)}
        data-cy="pipeline-stage-add"
      >
        <FiPlus />
      </IconButton>
    </Flex>
  );

  return (
    <>
      <AppModal
        isOpen={isOpen}
        onClose={close}
        title={t("stages.title")}
        description={t("stages.description", { name: detail.pipeline.name })}
        size="xl"
        primaryActionLabel={t("stages.save")}
        primaryActionIcon={<FiCheck aria-hidden />}
        onPrimaryAction={submit}
        isPrimaryDisabled={!isDraftValid(draft)}
        isPrimaryLoading={save.isPending}
        cancelActionIcon={<FiX aria-hidden />}
        footerLeft={
          <Text fontSize="sm" color="text.muted" data-cy="pipeline-stages-summary">
            {t("stages.summary", {
              count: draft.length + 2,
              custom: draft.length,
              max: MAX_STAGES_PER_PIPELINE,
            })}
          </Text>
        }
      >
        <Flex gap="1" overflowX="auto" pb="2" align="stretch" data-cy="pipeline-stages-editor">
          {entry ? <FixedStage name={entry.name} color={entry.color} badge={t("stages.entry")} /> : null}
          {insert(-1)}
          {draft.map((stage, index) => (
            <Flex key={stage.key} gap="1" flexShrink={0}>
              <Stack
                as="section"
                aria-label={stage.name || t("stages.unnamed")}
                w={COLUMN_WIDTH}
                gap="3"
                p="3"
                borderRadius="12px"
                borderWidth="1px"
                borderColor="border.subtle"
                bg="bg.subtle"
                data-cy="pipeline-stage-editor"
              >
                <FormField
                  label={t("stages.name")}
                  value={stage.name}
                  onChange={(name) => setDraft((current) => updateStage(current, stage.key, { name }))}
                  maxLength={MAX_STAGE_NAME_LENGTH}
                  error={stage.name.trim() ? undefined : t("errors.nameRequired")}
                  size="sm"
                  autoComplete="off"
                />
                <TagColorPicker
                  value={stage.color}
                  onChange={(color) => setDraft((current) => updateStage(current, stage.key, { color }))}
                />
                <Text fontSize="xs" color="text.muted">
                  {t("stages.deals", { count: stage.dealCount })}
                </Text>
                <Flex gap="1" justify="space-between">
                  <Flex gap="1">
                    <IconButton
                      aria-label={t("stages.moveLeft", { name: stage.name })}
                      size="xs"
                      variant="ghost"
                      disabled={index === 0}
                      onClick={() => setDraft((current) => moveStage(current, index, -1))}
                    >
                      <FiChevronLeft />
                    </IconButton>
                    <IconButton
                      aria-label={t("stages.moveRight", { name: stage.name })}
                      size="xs"
                      variant="ghost"
                      disabled={index === draft.length - 1}
                      onClick={() => setDraft((current) => moveStage(current, index, 1))}
                    >
                      <FiChevronRight />
                    </IconButton>
                  </Flex>
                  <IconButton
                    aria-label={t("stages.remove", { name: stage.name })}
                    size="xs"
                    variant="ghost"
                    onClick={() => remove(stage)}
                  >
                    <FiTrash2 />
                  </IconButton>
                </Flex>
              </Stack>
              {insert(index)}
            </Flex>
          ))}
          {exit ? <FixedStage name={exit.name} color={exit.color} badge={t("stages.exit")} /> : null}
        </Flex>
        {isFull ? (
          <Text fontSize="xs" color="text.muted" mt="2">
            {t("stages.full", { max: MAX_STAGES_PER_PIPELINE })}
          </Text>
        ) : null}
      </AppModal>
      <ConfirmDialog
        isOpen={pendingRemove !== null}
        onClose={() => setPendingRemove(null)}
        onConfirm={() => {
          if (pendingRemove) setDraft((current) => removeStage(current, pendingRemove.key));
          setPendingRemove(null);
        }}
        title={t("stages.removeTitle", { name: pendingRemove?.name ?? "" })}
        description={t("stages.removeDescription", { count: pendingRemove?.dealCount ?? 0 })}
        confirmLabel={t("stages.removeConfirm")}
      />
      <ConfirmDialog
        isOpen={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setConfirmDiscard(false);
          onClose();
        }}
        title={t("stages.discardTitle")}
        description={t("stages.discardDescription")}
        confirmLabel={t("stages.discardConfirm")}
      />
    </>
  );
}

function FixedStage({ name, color, badge }: { name: string; color: string; badge: string }) {
  return (
    <Stack
      as="section"
      aria-label={name}
      w="160px"
      flexShrink={0}
      gap="2"
      p="3"
      borderRadius="12px"
      borderWidth="1px"
      borderStyle="dashed"
      borderColor="border.subtle"
      data-cy="pipeline-stage-fixed"
    >
      <Flex align="center" gap="2">
        <TagDot color={color} />
        <Text fontSize="sm" fontWeight="semibold" truncate>
          {name}
        </Text>
      </Flex>
      <Box>
        <Text fontSize="xs" color="text.muted">
          {badge}
        </Text>
      </Box>
    </Stack>
  );
}
