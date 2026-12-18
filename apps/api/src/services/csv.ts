export const UTF8_BOM = '\uFEFF';

const FORMULA_PREFIX_PATTERN = /^[\s]*[=+\-@\t\r]/;

/**
 * Neutralize spreadsheet formula-injection prefixes on free-text CSV cells.
 */
export function sanitizeCsvText(value: string): string {
  if (!value) return '';
  if (FORMULA_PREFIX_PATTERN.test(value)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Format a single CSV cell per RFC 4180 while keeping raw numbers numeric.
 */
export function formatCsvCell(
  value: string | number | null | undefined,
  options: { sanitizeFormula?: boolean } = {},
): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  const text =
    options.sanitizeFormula === false ? value : sanitizeCsvText(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

export type CsvRowCell =
  | string
  | number
  | null
  | undefined
  | { value: string | number | null | undefined; sanitizeFormula?: boolean };

/**
 * Serialize a single CSV row according to RFC 4180 without trailing line break.
 */
export function serializeCsvRow(cells: CsvRowCell[]): string {
  return cells
    .map((cell) => {
      if (cell !== null && typeof cell === 'object') {
        return formatCsvCell(
          cell.value,
          cell.sanitizeFormula !== undefined
            ? { sanitizeFormula: cell.sanitizeFormula }
            : undefined,
        );
      }
      return formatCsvCell(cell);
    })
    .join(',');
}

/**
 * Serialize headers and rows into a UTF-8 BOM CSV document for Excel and Sheets.
 */
export function buildCsvDocument(
  headers: string[],
  rows: CsvRowCell[][],
): string {
  const lines = [serializeCsvRow(headers), ...rows.map(serializeCsvRow)];
  return `${UTF8_BOM}${lines.join('\r\n')}\r\n`;
}

const RESERVED_CSV_HEADERS = new Set(['__proto__', 'prototype', 'constructor']);

/**
 * Parse an RFC 4180 CSV document with header row into trimmed-header records.
 */
export function parseCsvRecords(content: string): Record<string, string>[] {
  const normalized = content.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let justClosedQuote = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
          justClosedQuote = true;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (justClosedQuote) {
      if (ch === ',') {
        row.push(field);
        field = '';
        justClosedQuote = false;
        continue;
      }
      if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && normalized[i + 1] === '\n') {
          i += 1;
        }
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        justClosedQuote = false;
        continue;
      }
      throw new Error(
        'CSV tidak valid: karakter tak terduga setelah tanda kutip penutup.',
      );
    }

    if (ch === '"') {
      if (field.length > 0) {
        throw new Error(
          'CSV tidak valid: tanda kutip muncul di tengah kolom tanpa pembuka.',
        );
      }
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (normalized[i + 1] === '\n') {
        i += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new Error('CSV tidak valid: tanda kutip tidak ditutup.');
  }

  if (field.length > 0 || row.length > 0 || justClosedQuote) {
    row.push(field);
    rows.push(row);
  }

  const nonEmptyRows = rows.filter(
    (cells) => !(cells.length === 1 && cells[0] === ''),
  );
  if (nonEmptyRows.length === 0) return [];

  const headers = nonEmptyRows[0]!.map((h) => h.trim());
  const seenHeaders = new Set<string>();
  for (const header of headers) {
    if (!header) {
      throw new Error('CSV tidak valid: nama kolom header tidak boleh kosong.');
    }
    if (RESERVED_CSV_HEADERS.has(header)) {
      throw new Error(
        `CSV tidak valid: nama kolom header terlarang "${header}".`,
      );
    }
    if (seenHeaders.has(header)) {
      throw new Error(`CSV tidak valid: header duplikat "${header}".`);
    }
    seenHeaders.add(header);
  }

  return nonEmptyRows.slice(1).map((cells, rowIndex) => {
    if (cells.length !== headers.length) {
      throw new Error(
        `CSV tidak valid pada baris ${rowIndex + 2}: jumlah kolom ${cells.length} tidak sesuai header (${headers.length}).`,
      );
    }
    const record = Object.create(null) as Record<string, string>;
    for (let idx = 0; idx < headers.length; idx++) {
      record[headers[idx]!] = cells[idx]!;
    }
    return record;
  });
}
