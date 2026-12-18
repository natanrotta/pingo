import { useCallback, useRef, useState, type DragEvent } from "react";
import {
  Box,
  Button,
  chakra,
  Flex,
  Icon,
  Text,
  VisuallyHidden,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FiDownload, FiUploadCloud } from "@/shared/components/icons";
import { ProgressBar } from "@/shared/components/ui/ProgressBar";
import { useNotify } from "@/shared/hooks/useNotify";
import { downloadBlob } from "@/shared/utils/download";
import {
  CONTACT_IMPORT_MAX_BYTES,
  CONTACT_IMPORT_MAX_ROWS,
  type ContactImportPreview,
} from "@/modules/contacts/domain/entities/ContactImport";
import { useUploadContactImport } from "@/modules/contacts/application/query/useContactImports";
import { contactImportTemplate } from "@/modules/contacts/presentation/utils/contactImport";

interface ContactImportUploadStepProps {
  onUploaded: (preview: ContactImportPreview) => void;
}

/** The CSV, dropped or picked; the template to fill. */
export function ContactImportUploadStep({
  onUploaded,
}: ContactImportUploadStepProps) {
  const { t, i18n } = useTranslation("contacts");
  const { showError } = useNotify();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setDragOver] = useState(false);
  const [ratio, setRatio] = useState<number | null>(null);
  const upload = useUploadContactImport();

  const handleFile = useCallback(
    async (file: File) => {
      if (!file.name.toLowerCase().endsWith(".csv")) {
        showError(undefined, t("import.upload.errors.invalidExtension"));
        return;
      }
      if (file.size > CONTACT_IMPORT_MAX_BYTES) {
        showError(undefined, t("import.upload.errors.tooLarge"));
        return;
      }
      try {
        setRatio(0);
        const preview = await upload.mutateAsync({
          file,
          onProgress: setRatio,
        });
        onUploaded(preview);
      } catch (error) {
        showError(error, t("import.upload.errors.uploadFailed"));
      } finally {
        setRatio(null);
      }
    },
    [onUploaded, showError, t, upload],
  );

  const downloadTemplate = () =>
    downloadBlob(
      t("import.upload.templateFile"),
      new Blob(
        [contactImportTemplate((field) => t(`import.fields.${field}`))],
        { type: "text/csv;charset=utf-8" },
      ),
    );

  const isParsing = upload.isPending && ratio !== null && ratio >= 1;
  const limit = CONTACT_IMPORT_MAX_ROWS.toLocaleString(i18n.language);

  return (
    <Flex direction="column" gap={4} align="stretch">
      <chakra.button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(event: DragEvent<HTMLElement>) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event: DragEvent<HTMLElement>) => {
          event.preventDefault();
          setDragOver(false);
          const file = event.dataTransfer.files?.[0];
          if (file) void handleFile(file);
        }}
        borderWidth="2px"
        borderStyle="dashed"
        borderColor={isDragOver ? "border.focus" : "border.strong"}
        bg={isDragOver ? "bg.brand.subtle" : "bg.muted"}
        borderRadius="lg"
        py={10}
        px={6}
        textAlign="center"
        transition="background-color 0.15s ease, border-color 0.15s ease"
        _hover={{ borderColor: "border.brand", bg: "bg.brand.subtle" }}
        _focusVisible={{ outline: "2px solid", outlineColor: "border.focus" }}
        cursor="pointer"
        disabled={upload.isPending}
        data-cy="contact-import-dropzone"
      >
        <VisuallyHidden>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            data-cy="contact-import-file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handleFile(file);
              event.target.value = "";
            }}
          />
        </VisuallyHidden>
        <Flex direction="column" align="center" gap={2}>
          <Icon as={FiUploadCloud} boxSize={10} color="text.brand" />
          <Text fontWeight="500" color="text.primary">
            {t("import.upload.dragHere")}
          </Text>
          <Text fontSize="sm" color="text.muted">
            {t("import.upload.orClick")} ·{" "}
            {t("import.upload.fileLimit", { limit })}
          </Text>
        </Flex>
      </chakra.button>

      {ratio !== null ? (
        <Box>
          <ProgressBar
            value={isParsing ? 1 : ratio}
            ariaLabel={t("import.upload.progressLabel")}
          />
          <Text mt={2} fontSize="sm" color="text.muted">
            {isParsing
              ? t("import.upload.parsing")
              : t("import.upload.uploading", {
                  percent: Math.round(ratio * 100),
                })}
          </Text>
        </Box>
      ) : null}

      <Flex justify="flex-end">
        <Button
          variant="plain"
          size="sm"
          color="text.brand"
          h="auto"
          p={0}
          onClick={downloadTemplate}
          data-cy="contact-import-template"
        >
          <FiDownload />
          {t("import.upload.downloadTemplate")}
        </Button>
      </Flex>
    </Flex>
  );
}
