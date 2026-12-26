import { FieldError } from "@/shared/components/forms/FieldError";
import { type ReactNode, type Ref, useLayoutEffect, useRef, useState } from "react";
import { Box, chakra, Flex, IconButton, Stack, Text } from "@chakra-ui/react";
import { gsap } from "@/shared/lib/motion/gsapRuntime";
import { useTranslation } from "react-i18next";
import { MAX_STAGE_NAME_LENGTH, MAX_STAGES_PER_PIPELINE, type TagColor } from "@pingo/shared-types";
import { PopoverContent, PopoverRoot, PopoverTrigger } from "@/components/ui/popover";
import { TagColorPicker, tagColorToken } from "@/modules/contacts";
import type { PipelineDetail } from "@/modules/pipeline/domain/entities/Pipeline";
import { useSavePipelineStages } from "@/modules/pipeline/application/query/usePipeline";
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
import {
  FiCheck,
  FiChevronLeft,
  FiChevronRight,
  FiFlag,
  FiKanban,
  FiLock,
  FiPlus,
  FiTrash2,
  FiX,
} from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { PageIconTile } from "@/shared/components/ui/PageIconTile";
import { useNotify } from "@/shared/hooks/useNotify";

const COLUMN_WIDTH = "236px";
const NEW_STAGE_COLOR: TagColor = "blue";

interface StagesEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The origin as the board has it. Mount one modal per opening (`key`):
   *  the editor starts from it. */
  detail: PipelineDetail;
}

/** The stages of an origin as the board shows them: Base and Concluído fixed
 *  at the ends, every other one with its color, its name, ‹ › to move and a
 *  bin; the "+" between two adds one there. Nothing is saved before "Salvar". */
export function StagesEditorModal({ isOpen, onClose, detail }: StagesEditorModalProps) {
  const { t } = useTranslation("pipeline");
  const { showError, showSuccess } = useNotify();
  const [draft, setDraft] = useState<DraftStage[]>(() => draftFrom(detail.stages));
  const [pendingRemove, setPendingRemove] = useState<DraftStage | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  /** The stage just added: it comes in animated and gets the focus. */
  const [added, setAdded] = useState<string | null>(null);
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

  const add = (index: number) => {
    const next = addStageAfter(draft, index, { name: t("stages.newName"), color: NEW_STAGE_COLOR });
    setDraft(next);
    setAdded(next === draft ? null : (next[index + 1]?.key ?? null));
  };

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

  const insert = (index: number) => <InsertGap disabled={isFull} onAdd={() => add(index)} />;

  return (
    <>
      <AppModal
        isOpen={isOpen}
        onClose={close}
        title={t("stages.title")}
        description={t("stages.description", {
          group: detail.group.name,
          name: detail.pipeline.name,
        })}
        titleIcon={<PageIconTile icon={FiKanban} />}
        size="cover"
        maxW="min(1180px, 94vw)"
        height="min(560px, 84dvh)"
        isBodyFill
        primaryActionLabel={t("stages.save")}
        primaryActionIcon={<FiCheck aria-hidden />}
        submitOnEnter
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
            {isFull ? ` · ${t("stages.full", { max: MAX_STAGES_PER_PIPELINE })}` : ""}
          </Text>
        }
      >
        <Flex
          flex="1"
          minH={0}
          p="3"
          gap="0"
          overflowX="auto"
          align="stretch"
          borderRadius="2xl"
          bg="bg.subtle"
          borderWidth="1px"
          borderColor="border.subtle"
          data-cy="pipeline-stages-editor"
        >
          {entry ? (
            <StageShell color={entry.color} label={entry.name} data-cy="pipeline-stage-fixed">
              <FixedHead name={entry.name} color={entry.color} badge={t("stages.entry")} icon="lock" />
              <Preview count={entry.dealCount} />
            </StageShell>
          ) : null}
          {insert(-1)}
          {draft.map((stage, index) => (
            <Flex key={stage.key} flexShrink={0} align="stretch">
              <EditableStage
                stage={stage}
                index={index}
                total={draft.length}
                isNew={stage.key === added}
                onChange={(patch) => setDraft((current) => updateStage(current, stage.key, patch))}
                onMove={(by) => setDraft((current) => moveStage(current, index, by))}
                onRemove={() => remove(stage)}
              />
              {insert(index)}
            </Flex>
          ))}
          {exit ? (
            <StageShell color={exit.color} label={exit.name} data-cy="pipeline-stage-fixed">
              <FixedHead name={exit.name} color={exit.color} badge={t("stages.exit")} icon="flag" />
              <Preview count={exit.dealCount} />
            </StageShell>
          ) : null}
        </Flex>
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

/** A column like the board's: a band of the stage's color on top. */
function StageShell({
  color,
  label,
  children,
  "data-cy": dataCy,
  shellRef,
}: {
  color: string;
  label: string;
  children: ReactNode;
  "data-cy": string;
  shellRef?: Ref<HTMLDivElement>;
}) {
  return (
    <Stack
      ref={shellRef}
      as="section"
      aria-label={label}
      w={COLUMN_WIDTH}
      flexShrink={0}
      gap="3"
      p="3"
      pt="3.5"
      borderRadius="xl"
      borderWidth="1px"
      borderColor="border.subtle"
      borderTopWidth="3px"
      borderTopColor={tagColorToken(color)}
      bg="bg.surface"
      boxShadow="xs"
      minH={0}
      data-cy={dataCy}
    >
      {children}
    </Stack>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <Flex
      as="span"
      align="center"
      gap="1"
      h="5"
      px="2"
      borderRadius="full"
      bg="bg.emphasized"
      fontSize="2xs"
      fontWeight="medium"
      color="text.muted"
      whiteSpace="nowrap"
    >
      {children}
    </Flex>
  );
}

function FixedHead({
  name,
  color,
  badge,
  icon,
}: {
  name: string;
  color: string;
  badge: string;
  icon: "lock" | "flag";
}) {
  const Glyph = icon === "lock" ? FiLock : FiFlag;
  return (
    <Stack gap="2.5">
      <Flex>
        <Chip>
          <Glyph aria-hidden size={10} />
          {badge}
        </Chip>
      </Flex>
      <Flex align="center" gap="2.5" minH="9">
        <Box boxSize="5" flexShrink={0} borderRadius="full" bg={tagColorToken(color)} aria-hidden />
        <Text fontSize="md" fontWeight="semibold" color="text.primary" truncate>
          {name}
        </Text>
      </Flex>
    </Stack>
  );
}

interface EditableStageProps {
  stage: DraftStage;
  index: number;
  total: number;
  isNew: boolean;
  onChange: (patch: Partial<Pick<DraftStage, "name" | "color">>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}

function EditableStage({ stage, index, total, isNew, onChange, onMove, onRemove }: EditableStageProps) {
  const { t } = useTranslation("pipeline");
  const node = useRef<HTMLDivElement | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const [colorOpen, setColorOpen] = useState(false);
  const isEmpty = !stage.name.trim();

  // A new stage grows in where the "+" was, and its name is ready to type.
  useLayoutEffect(() => {
    if (!isNew || !node.current) return undefined;
    node.current.scrollIntoView?.({ block: "nearest", inline: "nearest", behavior: "smooth" });
    input.current?.select();
    const tween = gsap.from(node.current, {
      opacity: 0,
      y: 14,
      scale: 0.96,
      duration: 0.38,
      ease: "power3.out",
      clearProps: "all",
    });
    return () => {
      tween.kill();
    };
  }, [isNew]);

  return (
    <StageShell
      shellRef={node}
      color={stage.color}
      label={stage.name || t("stages.unnamed")}
      data-cy="pipeline-stage-editor"
    >
      <Stack gap="2.5">
        <Flex align="center" gap="0.5">
          <Chip>{t("stages.position", { n: index + 1 })}</Chip>
          <Box flex="1" />
          <IconButton
            aria-label={t("stages.moveLeft", { name: stage.name })}
            size="2xs"
            variant="ghost"
            color="text.muted"
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            <FiChevronLeft />
          </IconButton>
          <IconButton
            aria-label={t("stages.moveRight", { name: stage.name })}
            size="2xs"
            variant="ghost"
            color="text.muted"
            disabled={index === total - 1}
            onClick={() => onMove(1)}
          >
            <FiChevronRight />
          </IconButton>
          <IconButton
            aria-label={t("stages.remove", { name: stage.name })}
            size="2xs"
            variant="ghost"
            color="status.error.fg"
            _hover={{ bg: "status.error.bg" }}
            onClick={onRemove}
          >
            <FiTrash2 />
          </IconButton>
        </Flex>
        <Flex align="center" gap="2.5">
          <PopoverRoot
            open={colorOpen}
            onOpenChange={({ open }) => setColorOpen(open)}
            positioning={{ placement: "bottom-start", gutter: 6 }}
            lazyMount
            unmountOnExit
          >
            <PopoverTrigger asChild>
              <chakra.button
                type="button"
                aria-label={t("stages.color", { name: stage.name })}
                display="grid"
                placeItems="center"
                boxSize="7"
                flexShrink={0}
                borderRadius="full"
                _hover={{ bg: "bg.muted" }}
                _focusVisible={{ outline: "2px solid", outlineColor: "border.focus" }}
              >
                <Box
                  boxSize="5"
                  borderRadius="full"
                  bg={tagColorToken(stage.color)}
                  boxShadow="0 0 0 3px {colors.bg.surface}, 0 0 0 4px {colors.border.default}"
                />
              </chakra.button>
            </PopoverTrigger>
            <PopoverContent w="auto" p="3" borderRadius="xl">
              <Box w="min(18rem, calc(100vw - 4rem))">
                <TagColorPicker
                  value={stage.color}
                  onChange={(color) => {
                    onChange({ color });
                    setColorOpen(false);
                  }}
                />
              </Box>
            </PopoverContent>
          </PopoverRoot>
          <chakra.input
            ref={input}
            aria-label={t("stages.name")}
            aria-invalid={isEmpty || undefined}
            value={stage.name}
            maxLength={MAX_STAGE_NAME_LENGTH}
            autoComplete="off"
            placeholder={t("stages.unnamed")}
            onChange={(event) => onChange({ name: event.target.value })}
            flex="1"
            minW={0}
            h="9"
            px="2"
            ms="-2"
            fontSize="md"
            fontWeight="semibold"
            color="text.primary"
            bg="transparent"
            borderRadius="md"
            borderWidth="1px"
            borderColor={isEmpty ? "status.error.fg" : "transparent"}
            transition="border-color 0.15s, background-color 0.15s"
            _hover={{ bg: "bg.subtle" }}
            _focus={{ outline: "none", borderColor: "border.focus", bg: "bg.surface" }}
          />
        </Flex>
        {isEmpty ? (
          <FieldError>
            {t("errors.nameRequired")}
          </FieldError>
        ) : null}
      </Stack>
      <Preview count={stage.dealCount} />
    </StageShell>
  );
}

/** How many deals the stage holds, over a few blank cards: the column as it
 *  will look on the board. */
function Preview({ count }: { count: number }) {
  const { t } = useTranslation("pipeline");
  return (
    <Stack gap="2" flex="1" minH={0} overflow="hidden">
      <Text fontSize="xs" color="text.muted">
        {t("stages.deals", { count })}
      </Text>
      {[1, 0.6, 0.3].map((opacity) => (
        <Stack
          key={opacity}
          aria-hidden
          gap="2"
          p="3"
          borderRadius="lg"
          borderWidth="1px"
          borderColor="border.subtle"
          bg="bg.subtle"
          opacity={opacity}
        >
          <Flex align="center" gap="2">
            <Box boxSize="6" borderRadius="full" bg="bg.emphasized" />
            <Stack gap="1.5" flex="1">
              <Box h="2" w="70%" borderRadius="full" bg="bg.emphasized" />
              <Box h="2" w="45%" borderRadius="full" bg="bg.emphasized" />
            </Stack>
          </Flex>
        </Stack>
      ))}
    </Stack>
  );
}

/** The gap between two columns: a hairline with a "+" that adds a stage there. */
function InsertGap({ disabled, onAdd }: { disabled: boolean; onAdd: () => void }) {
  const { t } = useTranslation("pipeline");
  return (
    <Flex
      position="relative"
      w="9"
      flexShrink={0}
      align="center"
      justify="center"
      css={{
        "&::before": {
          content: '""',
          position: "absolute",
          insetY: "3",
          left: "50%",
          w: "1px",
          bg: "border.subtle",
        },
      }}
    >
      <IconButton
        aria-label={t("stages.addHere")}
        size="xs"
        variant="outline"
        borderRadius="full"
        bg="bg.surface"
        color="text.muted"
        boxShadow="xs"
        disabled={disabled}
        onClick={onAdd}
        _hover={{ color: "text.primary", borderColor: "border.strong", transform: "scale(1.08)" }}
        transition="transform 0.15s, color 0.15s, border-color 0.15s"
        data-cy="pipeline-stage-add"
      >
        <FiPlus />
      </IconButton>
    </Flex>
  );
}
