import { useMemo } from "react";
import { Badge, Box, Flex, HStack, Table, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  NativeSelectField,
  NativeSelectRoot,
} from "@/components/ui/native-select";
import {
  CONTACT_IMPORT_FIELDS,
  type ContactImportField,
  type ContactImportMapping,
} from "@/modules/contacts/domain/entities/ContactImport";
import {
  isIdentifierField,
  setColumnField,
} from "@/modules/contacts/presentation/utils/contactImport";

/** The lines of the file the preview shows. */
const PREVIEW_ROWS = 3;

interface ContactImportMappingStepProps {
  headers: string[];
  previewRows: string[][];
  mapping: ContactImportMapping;
  onChange: (next: ContactImportMapping) => void;
}

/** Each column of the file → a field of the contact, with a preview. */
export function ContactImportMappingStep({
  headers,
  previewRows,
  mapping,
  onChange,
}: ContactImportMappingStepProps) {
  const { t } = useTranslation("contacts");

  const options = useMemo(
    () => [
      { value: "", label: t("import.mapping.ignore") },
      ...CONTACT_IMPORT_FIELDS.map((field) => ({
        value: field,
        label: t(`import.fields.${field}`),
      })),
    ],
    [t],
  );

  // In the order of the fields, each with the column that feeds it.
  const previewColumns = useMemo(
    () =>
      CONTACT_IMPORT_FIELDS.flatMap((field) => {
        const header = headers.find((column) => mapping[column] === field);
        return header
          ? [{ field, sourceIndex: headers.indexOf(header) }]
          : [];
      }),
    [headers, mapping],
  );

  return (
    <Flex direction="column" gap={5} align="stretch">
      <Text fontSize="sm" color="text.secondary">
        {t("import.mapping.subtitle")}
      </Text>

      <Box
        borderWidth="1px"
        borderColor="border.default"
        borderRadius="lg"
        overflow="hidden"
      >
        <Flex
          align="center"
          gap={4}
          px={4}
          py={2}
          bg="bg.muted"
          borderBottomWidth="1px"
          borderColor="border.default"
          fontSize="xs"
          fontWeight="500"
          color="text.muted"
          textTransform="uppercase"
          letterSpacing="wider"
        >
          <Box flex="1">{t("import.mapping.csvColumn")}</Box>
          <Box flex="1">{t("import.mapping.field")}</Box>
        </Flex>
        {headers.map((header) => {
          const field = mapping[header];
          return (
            <Flex
              key={header}
              align="center"
              gap={4}
              px={4}
              py={3}
              borderTopWidth="1px"
              borderColor="border.subtle"
              _first={{ borderTopWidth: 0 }}
              data-cy="contact-import-mapping-row"
            >
              <HStack flex="1" gap={2} minW={0}>
                <Text fontWeight="500" color="text.primary" lineClamp={1}>
                  {header}
                </Text>
                {field && isIdentifierField(field) ? (
                  <Badge bg="bg.brand.subtle" color="text.brand" fontWeight="500">
                    {t("import.mapping.identifierHint")}
                  </Badge>
                ) : null}
                {!field ? (
                  <Badge
                    bg="status.neutral.bg"
                    color="text.secondary"
                    fontWeight="500"
                    flexShrink={0}
                    data-cy="contact-import-ignore-badge"
                  >
                    {t("import.mapping.ignore")}
                  </Badge>
                ) : null}
              </HStack>
              <Box flex="1">
                <NativeSelectRoot size="sm">
                  <NativeSelectField
                    aria-label={t("import.mapping.fieldFor", { column: header })}
                    value={field ?? ""}
                    items={options}
                    onChange={(event) =>
                      onChange(
                        setColumnField(
                          mapping,
                          header,
                          event.currentTarget.value as ContactImportField | "",
                        ),
                      )
                    }
                  />
                </NativeSelectRoot>
              </Box>
            </Flex>
          );
        })}
      </Box>

      <Box>
        <Text fontSize="sm" fontWeight="500" color="text.primary" mb={2}>
          {t("import.mapping.previewTitle")}
        </Text>
        {previewColumns.length === 0 ? (
          <Text fontSize="sm" color="text.muted">
            {t("import.mapping.previewEmpty")}
          </Text>
        ) : (
          <Box
            borderWidth="1px"
            borderColor="border.default"
            borderRadius="lg"
            overflowX="auto"
          >
            <Table.Root size="sm">
              <Table.Header bg="bg.muted">
                <Table.Row>
                  {previewColumns.map(({ field }) => (
                    <Table.ColumnHeader key={field} color="text.muted">
                      {t(`import.fields.${field}`)}
                    </Table.ColumnHeader>
                  ))}
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {previewRows.slice(0, PREVIEW_ROWS).map((row, index) => (
                  <Table.Row key={index}>
                    {previewColumns.map(({ field, sourceIndex }) => (
                      <Table.Cell key={field} color="text.primary">
                        {row[sourceIndex] ?? ""}
                      </Table.Cell>
                    ))}
                  </Table.Row>
                ))}
              </Table.Body>
            </Table.Root>
          </Box>
        )}
      </Box>
    </Flex>
  );
}
