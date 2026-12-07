import {
  CONTACT_IMPORT_FIELDS,
  CONTACT_IMPORT_IDENTIFIER_FIELDS,
  type ContactImportField,
  type ContactImportMapping,
} from "@/modules/contacts/domain/entities/ContactImport";

/** The example line of the template. */
const TEMPLATE_EXAMPLE: Record<ContactImportField, string> = {
  name: "Maria Silva",
  email: "maria@exemplo.com",
  phone: "+5511999999999",
  tags: "cliente, vip",
};

export const isIdentifierField = (field: ContactImportField): boolean =>
  (CONTACT_IMPORT_IDENTIFIER_FIELDS as readonly string[]).includes(field);

/** The column takes the field (or none, with `""`): a field maps one column
 *  only, so the column that had it lets it go. */
export function setColumnField(
  mapping: ContactImportMapping,
  column: string,
  field: ContactImportField | "",
): ContactImportMapping {
  const next: ContactImportMapping = {};
  for (const [key, value] of Object.entries(mapping)) {
    if (key !== column && value !== field) next[key] = value;
  }
  if (field) next[column] = field;
  return next;
}

/** The identifier fields mapped, in their order: e-mail, then phone. */
export const mappedIdentifiers = (
  mapping: ContactImportMapping,
): ContactImportField[] => {
  const fields = new Set(Object.values(mapping));
  return CONTACT_IMPORT_IDENTIFIER_FIELDS.filter((field) => fields.has(field));
};

/** The columns of the file that are not imported. */
export const ignoredColumns = (
  headers: string[],
  mapping: ContactImportMapping,
): string[] => headers.filter((header) => !mapping[header]);

const csvCell = (value: string): string =>
  /[",;\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

/** A CSV with a column for each field, named as the screen names it (the
 *  server knows those names), and one example line. */
export function contactImportTemplate(
  labelOf: (field: ContactImportField) => string,
): string {
  const header = CONTACT_IMPORT_FIELDS.map((field) => csvCell(labelOf(field)));
  const example = CONTACT_IMPORT_FIELDS.map((field) =>
    csvCell(TEMPLATE_EXAMPLE[field]),
  );
  return `${header.join(",")}\n${example.join(",")}\n`;
}
