import {
  CONTACT_IMPORT_FIELDS,
  type ContactImportField,
  type ContactImportMappingDTO,
  type ImportContactRowDTO,
} from "@pingo/shared-types";
import { decodeText, detectDelimiter, parseCsv } from "@shared/util/csv";

/** A file read: its column names (unique, none blank) and its lines, each
 *  with one cell per column. */
export interface ContactImportFile {
  headers: string[];
  rows: string[][];
}

/** The longest a column name is kept. */
const MAX_HEADER = 100;

/** Column names each field is guessed from, compared without accents nor
 *  case. */
const ALIASES: Record<ContactImportField, string[]> = {
  name: ["nome", "nome completo", "name", "full name", "fullname", "nombre"],
  email: ["e-mail", "e mail", "email", "mail", "correo", "correo electronico"],
  phone: [
    "telefone",
    "celular",
    "fone",
    "whatsapp",
    "phone",
    "mobile",
    "cell",
    "telefono",
    "numero",
  ],
  tags: ["tags", "tag", "etiquetas", "etiqueta", "marcadores", "labels"],
};

/** The tags of a cell: `vip, sp; novo|lead`. */
const TAG_SEPARATOR = /[,;|]/;

const normalize = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[_\s]+/g, " ")
    .trim();

/** Blank names become "Coluna N"; a repeated one gets " (2)", " (3)"... so
 *  the mapping, keyed by name, reaches each column. */
const uniqueHeaders = (raw: string[]): string[] => {
  const seen = new Set<string>();
  return raw.map((value, index) => {
    const base = value.trim().slice(0, MAX_HEADER) || `Coluna ${index + 1}`;
    let name = base;
    for (let n = 2; seen.has(name.toLowerCase()); n += 1) {
      name = `${base} (${n})`;
    }
    seen.add(name.toLowerCase());
    return name;
  });
};

/** The CSV of an import: the first line names the columns. */
export function readContactImportFile(bytes: Uint8Array): ContactImportFile {
  const text = decodeText(bytes);
  const [first, ...lines] = parseCsv(text, detectDelimiter(text));
  if (!first) return { headers: [], rows: [] };
  const headers = uniqueHeaders(first);
  const rows = lines.map((line) =>
    headers.map((_, index) => (line[index] ?? "").trim()),
  );
  return { headers, rows };
}

/** A guess of each column by its name; a field is guessed for one column. */
export function guessContactImportMapping(
  headers: string[],
): ContactImportMappingDTO {
  const mapping: ContactImportMappingDTO = {};
  const taken = new Set<ContactImportField>();
  for (const header of headers) {
    const name = normalize(header);
    const field = CONTACT_IMPORT_FIELDS.find(
      (candidate) =>
        !taken.has(candidate) &&
        (candidate === name || ALIASES[candidate].includes(name)),
    );
    if (field) {
      mapping[header] = field;
      taken.add(field);
    }
  }
  return mapping;
}

/** A line of the file as a line of an import, by the mapping. */
export function toImportRow(
  headers: string[],
  cells: string[],
  mapping: ContactImportMappingDTO,
): ImportContactRowDTO {
  const row: ImportContactRowDTO = {};
  headers.forEach((header, index) => {
    const field = mapping[header];
    const value = cells[index]?.trim() ?? "";
    if (!field || !value) return;
    if (field === "tags") {
      row.tags = value
        .split(TAG_SEPARATOR)
        .map((tag) => tag.trim())
        .filter(Boolean);
    } else {
      row[field] = value;
    }
  });
  return row;
}
