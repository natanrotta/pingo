import { useEffect, useRef, useState } from "react";
import { Button, Separator } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  FiArrowLeft,
  FiArrowRight,
  FiPlay,
  FiX,
} from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { Stepper } from "@/shared/components/ui/Stepper";
import {
  CONTACT_IMPORT_MAX_ROWS,
  type ContactImportMapping,
  type ContactImportPreview,
} from "@/modules/contacts/domain/entities/ContactImport";
import {
  isContactImportRunning,
  useCancelContactImport,
  useCurrentContactImport,
  useStartContactImport,
} from "@/modules/contacts/application/query/useContactImports";
import { useContactImportModal } from "@/modules/contacts/presentation/hooks/useContactImportModal";
import { mappedIdentifiers } from "@/modules/contacts/presentation/utils/contactImport";
import { ContactImportHub } from "@/modules/contacts/presentation/components/ContactImportHub";
import { ContactImportHistory } from "@/modules/contacts/presentation/components/ContactImportHistory";
import { ContactImportUploadStep } from "@/modules/contacts/presentation/components/ContactImportUploadStep";
import { ContactImportMappingStep } from "@/modules/contacts/presentation/components/ContactImportMappingStep";
import { ContactImportConfirmStep } from "@/modules/contacts/presentation/components/ContactImportConfirmStep";
import { ContactImportProgressStep } from "@/modules/contacts/presentation/components/ContactImportProgressStep";

type View = "hub" | "new" | "history";

const STEPS = ["upload", "mapping", "confirm", "progress"] as const;
type Step = (typeof STEPS)[number];

/**
 * Importing contacts from a CSV: a hub (a new import or the history), then
 * the file, its columns, a last look and the progress. Once started it runs in
 * the background and the widget follows it; the modal can close at any time.
 */
export function ContactImportModal() {
  const { t } = useTranslation("contacts");
  const { isOpen, close } = useContactImportModal();
  const { current } = useCurrentContactImport();
  const start = useStartContactImport();
  const cancel = useCancelContactImport();

  const [view, setView] = useState<View>("hub");
  const [step, setStep] = useState<Step>("upload");
  const [preview, setPreview] = useState<ContactImportPreview | null>(null);
  const [mapping, setMapping] = useState<ContactImportMapping>({});
  const [isCancelOpen, setCancelOpen] = useState(false);

  const isRunning = isContactImportRunning(current);

  // On opening: the import running shows its progress (no other can start).
  const wasOpen = useRef(false);
  useEffect(() => {
    // Each opening starts clean (not on closing: it would show while it fades).
    if (isOpen && !wasOpen.current) {
      setView(isRunning ? "new" : "hub");
      setStep(isRunning ? "progress" : "upload");
      setPreview(null);
      setMapping({});
    }
    wasOpen.current = isOpen;
  }, [isOpen, isRunning]);

  const handleClose = () => close();

  const goToNew = () => {
    setView("new");
    setStep(isRunning ? "progress" : "upload");
  };

  const handleUploaded = (next: ContactImportPreview) => {
    setPreview(next);
    setMapping(next.detectedMapping);
    setStep("mapping");
  };

  const handleStart = async () => {
    if (!preview) return;
    try {
      await start.mutateAsync({ id: preview.import.id, mapping });
      // The widget follows it from here.
      handleClose();
    } catch {
      // The mutation's toast says it.
    }
  };

  const handleConfirmCancel = async () => {
    if (!current) return;
    try {
      await cancel.mutateAsync(current.id);
    } catch {
      // The mutation's toast says it.
    } finally {
      setCancelOpen(false);
    }
  };

  const totalRows = preview?.import.totalRows ?? 0;
  const hasIdentifier = mappedIdentifiers(mapping).length > 0;
  const stepIndex = STEPS.indexOf(step);
  // The progress of an import no longer followed falls back to the hub.
  const shownView: View =
    view === "new" && step === "progress" && !current ? "hub" : view;

  const description =
    shownView === "new"
      ? t("import.modal.stepProgress", {
          current: stepIndex + 1,
          total: STEPS.length,
          label: t(`import.modal.steps.${step}`),
        })
      : shownView === "history"
        ? t("import.history.subtitle")
        : t("import.hub.subtitle");

  const back = (onBack: () => void) => ({
    cancelActionLabel: t("import.modal.actions.back"),
    cancelActionIcon: <FiArrowLeft />,
    onCancelAction: onBack,
  });
  const closeAction = {
    cancelActionLabel: t("import.modal.actions.close"),
    cancelActionIcon: <FiX />,
    onCancelAction: handleClose,
  };

  const footer =
    shownView === "hub"
      ? closeAction
      : shownView === "history"
        ? back(() => setView("hub"))
        : step === "upload"
          ? back(() => setView("hub"))
          : step === "mapping"
            ? {
                ...back(() => setStep("upload")),
                primaryActionLabel: t("import.modal.actions.continue"),
                primaryActionIcon: <FiArrowRight />,
                onPrimaryAction: () => setStep("confirm"),
                isPrimaryDisabled: Object.keys(mapping).length === 0,
              }
            : step === "confirm"
              ? {
                  ...back(() => setStep("mapping")),
                  primaryActionLabel: t("import.modal.actions.start"),
                  primaryActionIcon: <FiPlay />,
                  onPrimaryAction: () => void handleStart(),
                  isPrimaryLoading: start.isPending,
                  isPrimaryDisabled:
                    !hasIdentifier || totalRows > CONTACT_IMPORT_MAX_ROWS,
                }
              : {
                  ...closeAction,
                  footerLeft: isRunning ? (
                    <Button
                      variant="ghost"
                      color="status.error.fg"
                      onClick={() => setCancelOpen(true)}
                      loading={cancel.isPending}
                      loadingText={t("import.progress.cancelling")}
                      data-cy="contact-import-cancel"
                    >
                      <FiX />
                      {t("import.modal.actions.cancel")}
                    </Button>
                  ) : undefined,
                };

  const renderStep = () => {
    if (step === "upload") {
      return <ContactImportUploadStep onUploaded={handleUploaded} />;
    }
    if (step === "mapping" && preview) {
      return (
        <ContactImportMappingStep
          headers={preview.headers}
          previewRows={preview.previewRows}
          mapping={mapping}
          onChange={setMapping}
        />
      );
    }
    if (step === "confirm" && preview) {
      return (
        <ContactImportConfirmStep
          rowCount={totalRows}
          headers={preview.headers}
          mapping={mapping}
        />
      );
    }
    return current ? (
      <ContactImportProgressStep contactImport={current} />
    ) : null;
  };

  return (
    <>
      <AppModal
        isOpen={isOpen}
        onClose={handleClose}
        title={t("import.modal.title")}
        description={description}
        size="xl"
        scrollBehavior="inside"
        {...footer}
      >
        {shownView === "hub" ? (
          <ContactImportHub
            onNew={goToNew}
            onHistory={() => setView("history")}
          />
        ) : shownView === "history" ? (
          <ContactImportHistory onImportNew={goToNew} />
        ) : (
          <>
            <Stepper
              steps={STEPS.map((key) => t(`import.modal.steps.${key}`))}
              current={stepIndex}
              ariaLabel={t("import.modal.stepsLabel")}
            />
            <Separator borderColor="border.subtle" my={5} />
            {renderStep()}
          </>
        )}
      </AppModal>
      <ConfirmDialog
        isOpen={isCancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={() => void handleConfirmCancel()}
        title={t("import.cancelDialog.title")}
        description={t("import.cancelDialog.body")}
        confirmLabel={t("import.cancelDialog.confirm")}
        cancelLabel={t("import.cancelDialog.keep")}
        isLoading={cancel.isPending}
      />
    </>
  );
}
