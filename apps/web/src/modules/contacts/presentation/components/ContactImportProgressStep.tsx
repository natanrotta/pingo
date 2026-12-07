import { Box, Flex, HStack, Icon, SimpleGrid, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  FiCheckCircle,
  FiSlash,
  FiUploadCloud,
  FiXCircle,
} from "@/shared/components/icons";
import { Notice } from "@/shared/components/ui/Notice";
import { ProgressBar } from "@/shared/components/ui/ProgressBar";
import {
  rowsDoneOf,
  type ContactImport,
} from "@/modules/contacts/domain/entities/ContactImport";

const COUNTERS = ["created", "updated", "skipped", "failed"] as const;

interface ContactImportProgressStepProps {
  contactImport: ContactImport;
}

/** An import as it runs, or how it ended. */
export function ContactImportProgressStep({
  contactImport,
}: ContactImportProgressStepProps) {
  const { t, i18n } = useTranslation("contacts");
  const { status, counters, totalRows, errorCode } = contactImport;
  const done = rowsDoneOf(counters);
  const isDone = status === "COMPLETED";
  const isFailed = status === "FAILED";
  const isCanceled = status === "CANCELED";
  const isRunning = !isDone && !isFailed && !isCanceled;
  const format = (value: number) => value.toLocaleString(i18n.language);

  const header = isDone
    ? { icon: FiCheckCircle, color: "status.success.fg", title: t("import.progress.completed") }
    : isCanceled
      ? { icon: FiSlash, color: "text.muted", title: t("import.progress.cancelled") }
      : isFailed
        ? { icon: FiXCircle, color: "status.error.fg", title: t("import.progress.failed") }
        : { icon: FiUploadCloud, color: "text.brand", title: t("import.progress.running") };

  return (
    <Flex direction="column" gap={5} align="stretch" data-cy="contact-import-progress">
      <HStack gap={3}>
        <Icon as={header.icon} boxSize={6} color={header.color} />
        <Text fontSize="lg" fontWeight="500" color="text.primary">
          {header.title}
        </Text>
      </HStack>

      {isFailed ? (
        <Notice tone="error">
          {t(`import.progress.errors.${errorCode ?? "default"}`, {
            defaultValue: t("import.progress.errors.default"),
          })}
        </Notice>
      ) : isCanceled ? null : (
        <Box>
          <ProgressBar
            value={isDone ? 1 : totalRows > 0 ? done / totalRows : 0}
            tone={isDone ? "success" : "info"}
            ariaLabel={t("import.progress.barLabel")}
          />
          <Text mt={2} fontSize="sm" color="text.muted">
            {t("import.progress.rowsDone", {
              done: format(done),
              total: format(totalRows),
            })}
          </Text>
        </Box>
      )}

      <SimpleGrid columns={{ base: 2, sm: 4 }} gap={3}>
        {COUNTERS.map((key) => (
          <Box
            key={key}
            bg="bg.muted"
            borderRadius="md"
            px={3}
            py={2}
            borderWidth="1px"
            borderColor="border.default"
            data-cy={`contact-import-counter-${key}`}
          >
            <Text fontSize="xs" color="text.muted" textTransform="uppercase">
              {t(`import.progress.counters.${key}`)}
            </Text>
            <Text fontSize="lg" fontWeight="600" color="text.primary">
              {format(counters[key])}
            </Text>
          </Box>
        ))}
      </SimpleGrid>

      {isRunning ? (
        <Text fontSize="sm" color="text.muted">
          {t("import.progress.closeHint")}
        </Text>
      ) : null}
    </Flex>
  );
}
