import { useMemo } from "react";
import {
  Box,
  Button,
  Collapsible,
  Flex,
  HStack,
  Icon,
  Text,
  useDisclosure,
} from "@chakra-ui/react";
import { Trans, useTranslation } from "react-i18next";
import {
  FiChevronDown,
  FiChevronUp,
  FiMail,
  FiPhone,
  FiShield,
  FiSlash,
} from "@/shared/components/icons";
import { Notice } from "@/shared/components/ui/Notice";
import {
  CONTACT_IMPORT_FIELDS,
  CONTACT_IMPORT_MAX_ROWS,
  type ContactImportMapping,
} from "@/modules/contacts/domain/entities/ContactImport";
import {
  ignoredColumns,
  mappedIdentifiers,
} from "@/modules/contacts/presentation/utils/contactImport";

const IDENTIFIER_ICONS = { email: FiMail, phone: FiPhone } as const;

interface ContactImportConfirmStepProps {
  rowCount: number;
  headers: string[];
  mapping: ContactImportMapping;
}

/** What will be imported and how duplicates are found, before it starts. */
export function ContactImportConfirmStep({
  rowCount,
  headers,
  mapping,
}: ContactImportConfirmStepProps) {
  const { t, i18n } = useTranslation("contacts");
  // Open: the mapping is what one checks here; it folds for a long file.
  const { open: isMappingOpen, onToggle } = useDisclosure({ defaultOpen: true });

  const identifiers = mappedIdentifiers(mapping);
  const ignored = ignoredColumns(headers, mapping);
  const mapped = useMemo(
    () =>
      CONTACT_IMPORT_FIELDS.flatMap((field) => {
        const header = headers.find((column) => mapping[column] === field);
        return header ? [{ header, field }] : [];
      }),
    [headers, mapping],
  );
  const format = (value: number) => value.toLocaleString(i18n.language);

  return (
    <Flex direction="column" gap={5} align="stretch">
      {rowCount > CONTACT_IMPORT_MAX_ROWS ? (
        <Notice tone="error" title={t("import.confirm.rowLimitTitle")}>
          {t("import.confirm.rowLimitBody", {
            rows: format(rowCount),
            limit: format(CONTACT_IMPORT_MAX_ROWS),
          })}
        </Notice>
      ) : null}

      <Text fontSize="md" color="text.primary">
        <Trans
          t={t}
          i18nKey="import.confirm.summary"
          count={rowCount}
          values={{ rows: format(rowCount) }}
          components={{ strong: <strong /> }}
        />
      </Text>

      {identifiers.length === 0 ? (
        <Notice tone="error" title={t("import.confirm.noIdentifierTitle")}>
          {t("import.confirm.noIdentifierBody")}
        </Notice>
      ) : (
        <Box
          bg="bg.muted"
          borderWidth="1px"
          borderColor="border.default"
          borderRadius="lg"
          p={4}
        >
          <HStack gap={2} mb={1}>
            <Icon as={FiShield} boxSize={4} color="text.brand" />
            <Text fontSize="sm" fontWeight="500" color="text.primary">
              {t("import.confirm.dedupeTitle")}
            </Text>
          </HStack>
          <Text fontSize="sm" color="text.secondary">
            {t("import.confirm.dedupeIntro")}
          </Text>
          <Flex wrap="wrap" gap={2} mt={3} data-cy="contact-import-dedupe-keys">
            {identifiers.map((field) => (
              <HStack
                key={field}
                gap={1.5}
                px={2.5}
                py={1}
                bg="bg.brand.subtle"
                borderWidth="1px"
                borderColor="border.brand"
                borderRadius="full"
              >
                <Icon
                  as={IDENTIFIER_ICONS[field as keyof typeof IDENTIFIER_ICONS]}
                  boxSize={3.5}
                  color="text.brand"
                />
                <Text fontSize="sm" fontWeight="500" color="text.brand">
                  {t(`import.fields.${field}`)}
                </Text>
              </HStack>
            ))}
          </Flex>
          <Text fontSize="sm" color="text.secondary" mt={3}>
            {t("import.confirm.dedupeBody")}
          </Text>
        </Box>
      )}

      <Box
        borderWidth="1px"
        borderColor="border.default"
        borderRadius="lg"
        overflow="hidden"
      >
        <Button
          variant="ghost"
          onClick={onToggle}
          justifyContent="space-between"
          w="full"
          color="text.secondary"
          borderRadius={0}
          aria-expanded={isMappingOpen}
        >
          {isMappingOpen
            ? t("import.confirm.hideMapping")
            : t("import.confirm.showMapping")}
          {isMappingOpen ? <FiChevronUp /> : <FiChevronDown />}
        </Button>
        <Collapsible.Root open={isMappingOpen}>
          <Collapsible.Content>
            <Box
              px={4}
              py={3}
              bg="bg.muted"
              borderTopWidth="1px"
              borderColor="border.default"
            >
              {mapped.map(({ header, field }) => (
                <HStack key={header} justify="space-between" py={1.5} fontSize="sm">
                  <Text color="text.muted" lineClamp={1}>
                    {header}
                  </Text>
                  <Text color="text.primary" fontWeight="500">
                    {t(`import.fields.${field}`)}
                  </Text>
                </HStack>
              ))}
            </Box>
          </Collapsible.Content>
        </Collapsible.Root>
      </Box>

      {ignored.length > 0 ? (
        <Box
          borderWidth="1px"
          borderColor="border.default"
          borderRadius="lg"
          p={4}
        >
          <Text fontSize="sm" fontWeight="500" color="text.secondary" mb={2}>
            {t("import.confirm.ignoredColumnsTitle")}
          </Text>
          <Flex wrap="wrap" gap={2} data-cy="contact-import-ignored-columns">
            {ignored.map((header) => (
              <HStack
                key={header}
                gap={1.5}
                px={2.5}
                py={1}
                bg="status.neutral.bg"
                borderWidth="1px"
                borderColor="border.default"
                borderRadius="full"
              >
                <Icon as={FiSlash} boxSize={3.5} color="text.muted" />
                <Text fontSize="sm" fontWeight="500" color="text.secondary" lineClamp={1}>
                  {header}
                </Text>
              </HStack>
            ))}
          </Flex>
        </Box>
      ) : null}
    </Flex>
  );
}
