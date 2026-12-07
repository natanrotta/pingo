/** The separators a spreadsheet saves with: `;` where the comma is the
 *  decimal mark (a pt-BR Excel), `,` elsewhere. */
const DELIMITERS = [",", ";"] as const;

export type CsvDelimiter = (typeof DELIMITERS)[number];

const BOM = "﻿";

/**
 * The text of a file: UTF-8 when it is valid UTF-8 (a BOM dropped), else
 * Windows-1252, what Excel saves a CSV with on a Windows in Portuguese or
 * Spanish.
 */
export function decodeText(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  return text.startsWith(BOM) ? text.slice(BOM.length) : text;
}

/** The separator the first line uses most, outside quotes (`,` on a tie). */
export function detectDelimiter(text: string): CsvDelimiter {
  const end = text.search(/\r?\n/);
  const firstLine = end === -1 ? text : text.slice(0, end);
  let best: CsvDelimiter = ",";
  let bestCount = -1;
  for (const delimiter of DELIMITERS) {
    let count = 0;
    let quoted = false;
    for (const char of firstLine) {
      if (char === '"') quoted = !quoted;
      else if (char === delimiter && !quoted) count += 1;
    }
    if (count > bestCount) {
      best = delimiter;
      bestCount = count;
    }
  }
  return best;
}

/**
 * The lines of a CSV (RFC 4180): a cell in quotes may hold the separator, a
 * line break and `""` for a quote. A line with only blank cells is left out.
 * Cells are not trimmed.
 */
export function parseCsv(text: string, delimiter: CsvDelimiter): string[][] {
  const lines: string[][] = [];
  let line: string[] = [];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    line.push(cell);
    cell = "";
  };
  const endLine = () => {
    endCell();
    if (line.some((value) => value.trim() !== "")) lines.push(line);
    line = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') {
        cell += char;
      } else if (text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else {
        quoted = false;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      endCell();
    } else if (char === "\n") {
      endLine();
    } else if (char === "\r") {
      if (text[i + 1] === "\n") i += 1;
      endLine();
    } else {
      cell += char;
    }
  }
  if (cell !== "" || line.length > 0) endLine();
  return lines;
}
