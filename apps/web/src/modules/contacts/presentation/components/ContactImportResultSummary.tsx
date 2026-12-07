import { Box, Flex, HStack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Tooltip } from "@/components/ui/tooltip";
import type { ContactImportCounters } from "@/modules/contacts/domain/entities/ContactImport";

const BUCKETS = [
  { key: "imported", field: "created", color: "status.success.fg" },
  { key: "duplicates", field: "updated", color: "status.info.fg" },
  { key: "ignored", field: "skipped", color: "text.muted" },
  { key: "errors", field: "failed", color: "status.error.fg" },
] as const;

interface ContactImportResultSummaryProps {
  counters: ContactImportCounters;
  /** Only the numbers, each named in a tooltip (a table cell). */
  compact?: boolean;
}

/** What came of an import's lines: a dot and a count for each outcome. */
export function ContactImportResultSummary({
  counters,
  compact = false,
}: ContactImportResultSummaryProps) {
  const { t } = useTranslation("contacts");
  const present = BUCKETS.map((bucket) => ({
    ...bucket,
    count: counters[bucket.field],
  })).filter((bucket) => bucket.count > 0);

  if (present.length === 0) {
    return (
      <Text fontSize="xs" color="text.secondary">
        —
      </Text>
    );
  }

  return (
    <Flex
      wrap="wrap"
      gap={compact ? 2.5 : 3}
      align="center"
      data-cy="contact-import-result-summary"
    >
      {present.map((bucket) => {
        const label = t(`import.summary.${bucket.key}`, { count: bucket.count });
        const dot = (
          <Box boxSize={2} borderRadius="full" bg={bucket.color} flexShrink={0} />
        );
        if (compact) {
          return (
            <Tooltip key={bucket.key} content={label} openDelay={200}>
              <HStack gap={1.5} aria-label={label}>
                {dot}
                <Text fontSize="xs" color="text.secondary" fontWeight="500">
                  {bucket.count}
                </Text>
              </HStack>
            </Tooltip>
          );
        }
        return (
          <HStack key={bucket.key} gap={1.5}>
            {dot}
            <Text fontSize="sm" color="text.secondary">
              {label}
            </Text>
          </HStack>
        );
      })}
    </Flex>
  );
}
