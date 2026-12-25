import { useState } from "react";
import {
  Button,
  Icon,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { AgentRefDTO } from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import { useContact, type TagWithCount } from "@/modules/contacts";
import type {
  DealCard,
  PipelineStage,
} from "@/modules/pipeline/domain/entities/Pipeline";
import {
  DealEditor,
  type DealTab,
} from "@/modules/pipeline/presentation/components/DealEditor";
import { useDeal } from "@/modules/pipeline/application/query/usePipelineDeals";
import { FiTrash2, FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";

const FORM_ID = "deal-form";

interface DealModalProps {
  /** The deal shown; null keeps the modal closed. */
  dealId: string | null;
  pipelineId: string;
  stages: PipelineStage[];
  tags: TagWithCount[];
  /** The tags were read: a tag the contact has and they do not was deleted. */
  areTagsLoaded: boolean;
  /** The agents a deal can go to (the active ones). */
  agents: readonly AgentRefDTO[];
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
 * A deal and its contact, as the contact modal is a contact, in tabs:
 * the deal (status and stage, value and assignee two by two, then the tags),
 * its custom fields, the contact's own form, and what happened to the
 * deal. One save keeps every form; the assignee is saved as it is chosen;
 * a deal won or lost is confirmed (and a reason asked) over the modal.
 */
export function DealModal({
  dealId,
  pipelineId,
  stages,
  tags,
  areTagsLoaded,
  agents,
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
        formId={FORM_ID}
        deal={deal}
        contact={contact}
        pipelineId={pipelineId}
        stages={stages}
        tags={tags}
        areTagsLoaded={areTagsLoaded}
        agents={agents}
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
      description={
        deal
          ? t("deals.modal.description", { name: deal.contact.name })
          : undefined
      }
      size="lg"
      maxW="min(48rem, calc(100vw - 24px))"
      // The tags' list hangs past the short tabs; the custom fields scroll.
      allowOverflow={tab !== "fields"}
      isBodyFlush
      isTabbed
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
