import { useEffect, useState, type ReactNode } from "react";
import {
  Box,
  Button,
  chakra,
  CloseButton,
  Flex,
  Icon,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  FiAlertCircle,
  FiCheckCircle,
  FiSlash,
  FiUploadCloud,
  FiX,
} from "@/shared/components/icons";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { ProgressBar } from "@/shared/components/ui/ProgressBar";
import {
  rowsDoneOf,
  type ContactImport,
} from "@/modules/contacts/domain/entities/ContactImport";
import {
  useCancelContactImport,
  useContactImportSync,
  useCurrentContactImport,
} from "@/modules/contacts/application/query/useContactImports";
import { openContactImportModal } from "@/modules/contacts/presentation/hooks/useContactImportModal";
import { ContactImportResultSummary } from "@/modules/contacts/presentation/components/ContactImportResultSummary";
import { ContactImportModal } from "@/modules/contacts/presentation/components/ContactImportModal";

/** How long a completed or canceled import stays on screen; a failed one stays
 *  until it is closed. */
export const CONTACT_IMPORT_HIDE_MS = 8_000;

/**
 * The import of contacts over every screen: its progress while it runs (a
 * click opens the modal), how it ended once it is over. It also holds the
 * import modal, one for every place that opens it.
 */
export function ContactImportWidget() {
  const { t } = useTranslation("contacts");
  useContactImportSync();
  const { current, dismiss } = useCurrentContactImport();
  const cancel = useCancelContactImport();
  const [isCancelOpen, setCancelOpen] = useState(false);

  const status = current?.status;
  useEffect(() => {
    if (status !== "COMPLETED" && status !== "CANCELED") return;
    const timer = setTimeout(dismiss, CONTACT_IMPORT_HIDE_MS);
    return () => clearTimeout(timer);
  }, [status, dismiss]);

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

  const retry = () => {
    dismiss();
    openContactImportModal();
  };

  return (
    <>
      {current && current.status !== "PENDING" ? (
        <Box
          as="section"
          aria-label={t("import.widget.region")}
          w={{ base: "calc(100vw - 24px)", sm: "340px" }}
          bg="bg.surface"
          borderWidth="1px"
          borderColor="border.subtle"
          borderRadius="xl"
          boxShadow="shadow.toast"
          p={4}
          data-cy="contact-import-widget"
        >
          {current.status === "PROCESSING" ? (
            <RunningCard
              contactImport={current}
              onCancel={() => setCancelOpen(true)}
              isCancelling={cancel.isPending}
            />
          ) : current.status === "COMPLETED" ? (
            <EndedCard
              icon={FiCheckCircle}
              color="status.success.fg"
              title={t("import.widget.completedTitle")}
              onDismiss={dismiss}
            >
              <ContactImportResultSummary counters={current.counters} />
            </EndedCard>
          ) : current.status === "CANCELED" ? (
            <EndedCard
              icon={FiSlash}
              color="text.muted"
              title={t("import.widget.cancelledTitle")}
              onDismiss={dismiss}
            >
              <Text fontSize="sm" color="text.secondary">
                {t("import.widget.cancelledSummary")}
              </Text>
            </EndedCard>
          ) : (
            <EndedCard
              icon={FiAlertCircle}
              color="status.error.fg"
              title={t("import.widget.failedTitle")}
              onDismiss={dismiss}
            >
              <Text fontSize="sm" color="text.secondary">
                {t(`import.progress.errors.${current.errorCode ?? "default"}`, {
                  defaultValue: t("import.progress.errors.default"),
                })}
              </Text>
              <Button size="xs" variant="outline" mt={3} onClick={retry}>
                {t("import.widget.tryAgain")}
              </Button>
            </EndedCard>
          )}
        </Box>
      ) : null}
      <ContactImportModal />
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

interface RunningCardProps {
  contactImport: ContactImport;
  onCancel: () => void;
  isCancelling: boolean;
}

function RunningCard({
  contactImport,
  onCancel,
  isCancelling,
}: RunningCardProps) {
  const { t, i18n } = useTranslation("contacts");
  const done = rowsDoneOf(contactImport.counters);
  const total = contactImport.totalRows;
  const format = (value: number) => value.toLocaleString(i18n.language);
  return (
    <>
      <chakra.button
        type="button"
        display="flex"
        gap={3}
        alignItems="flex-start"
        textAlign="left"
        w="full"
        onClick={openContactImportModal}
        aria-label={t("import.widget.openDetails")}
        _hover={{ opacity: 0.85 }}
        _focusVisible={{ outline: "2px solid", outlineColor: "border.focus" }}
        data-cy="contact-import-widget-open"
      >
        <Icon as={FiUploadCloud} boxSize={5} color="text.brand" mt={0.5} />
        <Box flex="1" minW={0}>
          <Text
            fontSize="sm"
            fontWeight="500"
            color="text.primary"
            lineClamp={1}
          >
            {t("import.widget.running")}
          </Text>
          <Box mt={2}>
            <ProgressBar
              value={total > 0 ? done / total : 0}
              ariaLabel={t("import.progress.barLabel")}
            />
          </Box>
          <Text fontSize="xs" color="text.muted" mt={1.5}>
            {format(done)}/{total > 0 ? format(total) : "—"}
          </Text>
        </Box>
      </chakra.button>
      <Flex justify="flex-end" mt={2}>
        <Button
          size="xs"
          variant="ghost"
          color="status.error.fg"
          onClick={onCancel}
          loading={isCancelling}
          data-cy="contact-import-widget-cancel"
        >
          <FiX />
          {t("import.widget.cancel")}
        </Button>
      </Flex>
    </>
  );
}

interface EndedCardProps {
  icon: typeof FiCheckCircle;
  color: string;
  title: string;
  onDismiss: () => void;
  children: ReactNode;
}

function EndedCard({
  icon,
  color,
  title,
  onDismiss,
  children,
}: EndedCardProps) {
  const { t } = useTranslation("contacts");
  return (
    <Flex align="flex-start" gap={3} role="status">
      <Icon as={icon} boxSize={5} color={color} mt={0.5} />
      <Box flex="1" minW={0}>
        <Text fontSize="sm" fontWeight="500" color="text.primary">
          {title}
        </Text>
        <Box mt={1}>{children}</Box>
      </Box>
      <CloseButton
        size="sm"
        onClick={onDismiss}
        aria-label={t("import.widget.dismiss")}
        data-cy="contact-import-widget-dismiss"
      />
    </Flex>
  );
}
