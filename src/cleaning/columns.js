// Finds the headings in a sheet and works out what each column means.

import { FIELDS, fieldLabel, findFieldByHeading, isKnownField } from './fields.js';
import { readDate } from './dates.js';
import { readNumber } from './numbers.js';
import {
  cellContent,
  columnLetter,
  findCurrency,
  isFilled,
  simplify,
  simplifyHeading,
  trimSpaces,
} from './text.js';

const ROWS_TO_SEARCH = 25;

const recognize = (heading) => findFieldByHeading(simplifyHeading(heading));

/** True for a cell that holds an amount or a date. */
export function looksLikeData(cell) {
  const content = cellContent(cell);
  return typeof content === 'number' || Boolean(readNumber(content ?? '') || readDate(content));
}

/**
 * Finds the row with the headings. They are not always on the first row.
 * Each row gets points: known headings count most, and numbers count against it.
 * Returns the row's position, or -1 if there are no headings.
 */
export function findHeadingRow(rows) {
  const filledCells = (row) => row.filter(isFilled);
  const isSingleColumn = rows.every((row) => filledCells(row).length < 2);
  let bestRow = -1;
  let bestScore = 0;

  rows.slice(0, ROWS_TO_SEARCH).forEach((row, index) => {
    const cells = filledCells(row);
    if (cells.length === 0 || (cells.length === 1 && !isSingleColumn)) return;
    const dataCells = cells.filter(looksLikeData).length;
    const known = new Set(cells.map((cell) => recognize(cellContent(cell))).filter(Boolean)).size;
    const score = known * 3 + (cells.length - dataCells) * 0.5 - dataCells * 3;
    if (score > bestScore && (known || !dataCells)) {
      bestScore = score;
      bestRow = index;
    }
  });
  return bestRow;
}

/** The id of a column we don't recognize. It keeps its own name in the report. */
export const ownColumnId = (heading, index) => 'own:' + (simplify(heading) || columnLetter(index));
export const isOwnColumn = (id) => id.startsWith('own:');

/**
 * Describes every column of one sheet.
 * `sheet.headingRow` and `sheet.columnChoices` hold what the person picked, and always win.
 */
export function describeColumns(sheet) {
  const headingRow = sheet.headingRow ?? findHeadingRow(sheet.rows);
  const choices = sheet.columnChoices ?? {};
  const headingCells = headingRow >= 0 ? sheet.rows[headingRow] : [];
  const dataRows = sheet.rows.slice(headingRow + 1);
  const width = sheet.rows.reduce((widest, row) => Math.max(widest, row.length), 0);
  const headings = Array.from({ length: width }, (_, i) => trimSpaces(cellContent(headingCells[i])));

  // With both "Amount" and "Total" in one sheet, "Amount" is the price before tax.
  const saysTotal = (heading) => /total|gross|incl/i.test(heading);
  const hasClearTotal = headings.some((h) => recognize(h) === 'total' && saysTotal(h));

  const taken = new Set(Object.values(choices).filter(isKnownField));
  const columns = [];

  headings.forEach((heading, index) => {
    const example = dataRows.find((row) => isFilled(row[index]));
    if (!heading && !example) return;

    const title = heading || 'Column ' + columnLetter(index);
    let label = title;
    let field = choices[index];

    if (!field) {
      field = recognize(heading);
      if (field === 'total' && hasClearTotal && !saysTotal(heading)) field = 'net';
      if (taken.has(field)) field = null; // Two columns can't both be the date, for example.
    }
    if (!field) {
      const firstId = ownColumnId(title, index);
      field = firstId;
      for (let copy = 2; taken.has(field); copy++) {
        field = `${firstId} ${copy}`;
        label = `${title} ${copy}`;
      }
    }
    taken.add(field);

    columns.push({
      index,
      title,
      label,
      field,
      currency: findCurrency(heading),
      example: example ? trimSpaces(cellContent(example[index])) : '',
    });
  });
  return { headingRow, columns };
}

/** Columns for the finished report: the known ones in their usual order, then the rest. */
export function reportColumns(records, ownColumns) {
  const all = [
    ...FIELDS.map(({ id, type }) => ({ field: id, label: fieldLabel(id), type })),
    ...[...ownColumns].map(([field, label]) => ({ field, label, type: 'text' })),
  ];
  return all.filter(({ field }) => records.some((record) => record.values[field] !== undefined));
}
