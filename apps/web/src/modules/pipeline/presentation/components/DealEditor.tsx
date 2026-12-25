import { useEffect, useState, type FormEvent } from "react";
import { Box, chakra } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { AgentRefDTO } from "@pingo/shared-types";
import {
  ContactFormFields,
  useContactForm,
  type Contact,
  type TagWithCount,
} from "@/modules/contacts";
import {
  RecordFieldsPanel,
  useRecordFieldsForm,
} from "@/modules/custom-fields";
import type {
  DealCard,
  LostReason,
  PipelineStage,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { DealFieldsTab } from "@/modules/pipeline/presentation/components/DealFieldsTab";
import { DealHistoryTab } from "@/modules/pipeline/presentation/components/DealHistoryTab";
import { DealNoteField } from "@/modules/pipeline/presentation/components/DealNoteField";
import {
  useAddDealNote,
  useRefreshDealContact,
  useSetDealTags,
  useUpdateDeal,
  useUpdateDealStatus,
} from "@/modules/pipeline/application/query/usePipelineDeals";
import {
  draftOf,
  sameIds,
  type DealDraft,
} from "@/modules/pipeline/presentation/utils/dealDraft";
import { PageTabs } from "@/shared/components/ui/PageTabs";
import { useNotify } from "@/shared/hooks/useNotify";

export type DealTab = "deal" | "fields" | "contact" | "history";

interface DealEditorProps {
  /** The id the modal's save button submits. */
  formId: string;
  deal: DealCard;
  contact: Contact;
  pipelineId: string;
  stages: PipelineStage[];
  tags: TagWithCount[];
  areTagsLoaded: boolean;
  /** The agents a deal can go to (the active ones). */
  agents: readonly AgentRefDTO[];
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

/** The forms of one deal (its own, its custom fields, its contact) and its history, mounted per deal (`key`): the
 *  forms start from it. */
export function DealEditor({
  formId,
  deal,
  contact,
  pipelineId,
  stages,
  tags,
  areTagsLoaded,
  agents,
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
  const customFields = useRecordFieldsForm("deal", deal.id);
  const [form, setForm] = useState<DealDraft>(() => draftOf(deal));
  const updateStatus = useUpdateDealStatus(pipelineId);
  const addNote = useAddDealNote(pipelineId, deal.id);
  const [note, setNote] = useState("");
  const hasNote = note.trim() !== "";
  // A lost deal's reason, when another is picked here.
  const [lostReason, setLostReason] = useState<LostReason | null>(null);
  const change = <K extends keyof DealDraft>(field: K, value: DealDraft[K]) =>
    setForm((current) => ({ ...current, [field]: value }));

  const isOpenStatus = form.status === "OPEN";
  const valueChanged = form.valueCents !== deal.valueCents;
  const tagsChanged = !sameIds(
    form.tagIds,
    deal.dealTags.map((tag) => tag.id),
  );
  // Open: another stage. Closed: taken out of Concluído, which opens it there.
  const stageChanged = isOpenStatus && form.stageId !== deal.stageId;
  const statusChanged = form.status !== deal.status;
  const reasonChanged =
    deal.status === "LOST" &&
    form.status === "LOST" &&
    lostReason !== null &&
    lostReason.label !== deal.lostReason;
  const hasChanges =
    valueChanged ||
    tagsChanged ||
    stageChanged ||
    statusChanged ||
    reasonChanged ||
    hasNote ||
    customFields.hasChanges ||
    contactForm.hasChanges;
  const isSaving =
    updateDeal.isPending ||
    setDealTags.isPending ||
    updateStatus.isPending ||
    addNote.isPending ||
    customFields.isSaving ||
    contactForm.isSaving;

  useEffect(() => {
    onStateChange({ hasChanges, isSaving });
  }, [hasChanges, isSaving, onStateChange]);

  const saveNote = async () => {
    try {
      await addNote.mutateAsync(note.trim());
      setNote("");
      return true;
    } catch {
      // Said by the hook; what was typed stays.
      return false;
    }
  };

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
    if ((await customFields.save()) === "invalid") return onTabChange("fields");
    if (hasNote && !(await saveNote())) return onTabChange("history");
    try {
      await Promise.all([
        valueChanged
          ? updateDeal.mutateAsync({
              id: deal.id,
              input: { valueCents: form.valueCents },
            })
          : null,
        tagsChanged
          ? setDealTags.mutateAsync({ id: deal.id, tagIds: form.tagIds })
          : null,
        reasonChanged
          ? updateStatus.mutateAsync({
              id: deal.id,
              input: { status: "LOST", lostReasonId: lostReason.id },
            })
          : null,
      ]);
    } catch {
      // Said by the hooks; the modal stays, with what was typed.
      return onTabChange("deal");
    }
    if (stageChanged) onMoveStage(deal, form.stageId);
    if (
      valueChanged ||
      tagsChanged ||
      reasonChanged ||
      hasNote ||
      customFields.hasChanges ||
      contactForm.hasChanges
    )
      showSuccess(t("deals.modal.saved"));
    // Won or lost is confirmed over this modal, which the board closes then.
    if (statusChanged && form.status !== "OPEN")
      return onCloseDeal(deal, form.status);
    // Open again where it came from, unless a stage was picked (the move
    // opens it there).
    if (statusChanged && !stageChanged) onReopen(deal);
    onDone();
  };

  // A closed deal also lists Concluído, where it is.
  const stageOptions = stages
    .filter((item) => item.kind !== "EXIT" || item.id === deal.stageId)
    .map((item) => ({ value: item.id, label: item.name }));
  const hasContactError =
    contactForm.formError !== null ||
    Object.values(contactForm.errors).some(Boolean);

  return (
    <chakra.form
      id={formId}
      onSubmit={(event) => void handleSubmit(event)}
      noValidate
      data-cy="pipeline-deal-modal"
    >
      <PageTabs
        items={[
          { value: "deal", label: t("deals.modal.tabs.deal") },
          {
            value: "fields",
            label: t("deals.modal.tabs.fields"),
            hasAlert: customFields.isMissing,
            alertLabel: t("deals.modal.tabs.fieldsMissing"),
          },
          {
            value: "contact",
            label: t("deals.modal.tabs.contact"),
            hasAlert: hasContactError,
            alertLabel: t("deals.modal.tabs.contactError"),
          },
          { value: "history", label: t("deals.modal.tabs.history") },
        ]}
        value={tab}
        onChange={(value) => onTabChange(value as DealTab)}
        ariaLabel={t("deals.modal.tabs.label")}
      >
        <Box p="6">
          {tab === "deal" ? (
            <DealFieldsTab
              deal={deal}
              pipelineId={pipelineId}
              form={form}
              onChange={change}
              stageOptions={stageOptions}
              tags={tags}
              agents={agents}
              lostReason={lostReason}
              onLostReasonChange={setLostReason}
              now={now}
            />
          ) : tab === "fields" ? (
            <RecordFieldsPanel form={customFields} />
          ) : tab === "contact" ? (
            <ContactFormFields
              form={contactForm}
              contact={contact}
              tags={tags}
            />
          ) : (
            <DealHistoryTab
              pipelineId={pipelineId}
              dealId={deal.id}
              noteField={
                <DealNoteField
                  text={note}
                  onTextChange={setNote}
                  isAdding={addNote.isPending}
                  onAdd={() => void saveNote()}
                />
              }
            />
          )}
        </Box>
      </PageTabs>
    </chakra.form>
  );
}
