// Turns CSV and Excel files into rows of cells.

import { cellContent, findCurrency, isFilled } from './cleaning/text.js';

const BIGGEST_FILE = 25_000_000; // 25 MB
const MOST_COLUMNS = 200;

/** Splits CSV text into rows. Handles "quoted, cells" and quotes written twice inside them. */
function splitCsv(text, separator, mostRows = Infinity) {
  const rows = [];
  let row = [];
  let cell = '';
  let insideQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const character = text[i];
    if (insideQuotes) {
      if (character !== '"') cell += character;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else insideQuotes = false;
    } else if (character === '"' && cell.trim() === '') {
      insideQuotes = true;
      cell = '';
    } else if (character === separator) {
      row.push(cell);
      cell = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      if (rows.length >= mostRows) return rows;
    } else {
      cell += character;
    }
  }
  if (cell !== '' || row.length) rows.push([...row, cell]);
  return rows;
}

/** Finds the separator that gives the most rows of the same width. */
function findSeparator(text) {
  let best = ',';
  let bestScore = -1;
  for (const separator of [',', ';', '\t', '|']) {
    const rowsPerWidth = {};
    for (const { length } of splitCsv(text, separator, 40)) {
      if (length > 1) rowsPerWidth[length] = (rowsPerWidth[length] ?? 0) + 1;
    }
    const scores = Object.entries(rowsPerWidth).map(
      ([width, rows]) => rows * 10 + Math.min(Number(width), 20),
    );
    const score = Math.max(0, ...scores);
    if (score > bestScore) {
      bestScore = score;
      best = separator;
    }
  }
  return best;
}

export function readCsvText(input) {
  const text = input.replace(/^\ufeff/, '');
  // Some Excel exports name the separator on the first line, as in "sep=;".
  const named = text.match(/^sep=(.)\r?\n/i);
  if (named) return splitCsv(text.slice(named[0].length), named[1]);
  return splitCsv(text, findSeparator(text));
}

/** Older programs don't save text as UTF-8, which would turn "é" into nonsense. */
export function decodeText(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

const joinRichText = (parts) => parts.map((part) => part.text).join('');

/** Gets the plain value out of an Excel cell, which may be a formula, a link or styled text. */
function readExcelCell(cell) {
  if (cell.isMerged && cell.master !== cell) return '';
  let { value } = cell;

  if (value && typeof value === 'object' && !(value instanceof Date)) {
    if (value.richText) value = joinRichText(value.richText);
    else if ('result' in value || 'formula' in value || 'sharedFormula' in value) value = value.result ?? '';
    else if ('text' in value)
      value = typeof value.text === 'object' ? joinRichText(value.text?.richText ?? []) : value.text;
    if (value?.error) value = value.error;
  }

  if (value == null) return '';
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  if (typeof value === 'number') return readExcelNumber(value, String(cell.numFmt ?? ''));
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return typeof value === 'object' ? '' : String(value);
}

/** The cell's number format can hold leading zeros (00042) or a currency (€5.00). */
function readExcelNumber(number, format) {
  if (/^0{2,}$/.test(format)) return String(number).padStart(format.length, '0');
  const currency = findCurrency(format.replace(/\[\$([^\]-]*)[^\]]*\]/g, '$1').replace(/"/g, ''));
  return currency ? { number, currency } : number;
}

/** Reads every visible sheet of an ExcelJS workbook. */
export function readWorkbook(workbook) {
  const sheets = [];
  const hiddenSheets = [];
  workbook.eachSheet((worksheet) => {
    if (worksheet.state && worksheet.state !== 'visible') {
      hiddenSheets.push(worksheet.name);
      return;
    }
    const width = Math.min(worksheet.columnCount, MOST_COLUMNS);
    const rows = [];
    for (let rowNumber = 1; rowNumber <= worksheet.rowCount; rowNumber++) {
      const row = worksheet.getRow(rowNumber);
      rows.push(Array.from({ length: width }, (_, i) => readExcelCell(row.getCell(i + 1))));
    }
    if (rows.some((row) => row.some(isFilled))) sheets.push({ sheetName: worksheet.name, rows });
  });
  return { sheets, hiddenSheets };
}

/**
 * Reads one file the person dropped in.
 * Returns { sheets, warning }. Throws an error that finishes the sentence "<file name> ...".
 */
export async function readFile(file, ExcelJS) {
  if (file.size > BIGGEST_FILE) throw new Error('is over 25 MB, which is too big for this version');

  if (/\.(xlsx|xlsm)$/i.test(file.name)) {
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(await file.arrayBuffer());
    } catch {
      throw new Error('could not be opened. It may be damaged or locked with a password');
    }
    const { sheets, hiddenSheets } = readWorkbook(workbook);
    if (!sheets.length) throw new Error('has no filled-in sheets');
    const isOnlySheet = sheets.length === 1;
    return {
      sheets: sheets.map(({ sheetName, rows }) => ({
        file: file.name,
        sheetName: isOnlySheet ? '' : sheetName,
        rows,
      })),
      warning: hiddenSheets.length ? `${file.name}: skipped hidden sheets: ${hiddenSheets.join(', ')}.` : '',
    };
  }

  if (/\.(csv|tsv|txt)$/i.test(file.name)) {
    const rows = readCsvText(decodeText(await file.arrayBuffer()));
    if (!rows.some((row) => row.some((cell) => cellContent(cell).trim()))) throw new Error('is empty');
    return { sheets: [{ file: file.name, sheetName: '', rows }], warning: '' };
  }

  if (/\.xls$/i.test(file.name)) throw new Error('is an old Excel file. Open it and save it as .xlsx');
  if (/\.pdf$/i.test(file.name)) throw new Error("is a PDF, which this version can't read");
  throw new Error('is not an Excel or CSV file');
}
