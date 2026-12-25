// Finds records that appear more than once.

import { fieldLabel } from './fields.js';
import { simplify } from './text.js';

const MATCHES_NEEDED = 3; // A copy must agree on at least this many columns.
const MOST_TO_COMPARE = 200; // Keeps very repetitive files fast.

const isSameValue = (a, b) =>
  typeof a === 'number' || typeof b === 'number' ? a === b : simplify(a) === simplify(b);

const countFilled = (record, fields) => fields.filter((field) => record.values[field] !== undefined).length;

export function addProblem(record, problem) {
  if (!record.problems.includes(problem)) record.problems.push(problem);
}

/** Compares the columns that both records have filled in. */
function compare(a, b, fields) {
  let matches = 0;
  const differences = [];
  for (const field of fields) {
    if (a.values[field] === undefined || b.values[field] === undefined) continue;
    if (isSameValue(a.values[field], b.values[field])) matches++;
    else differences.push(field);
  }
  return { matches, differences };
}

/** Copies over anything the removed record had and the kept one did not. */
function fillGaps(kept, removed, fields) {
  for (const field of fields) {
    if (kept.values[field] !== undefined || removed.values[field] === undefined) continue;
    kept.values[field] = removed.values[field];
    if (field === 'date') kept.problems = kept.problems.filter((problem) => problem !== 'No date');
    if (field === 'total') kept.problems = kept.problems.filter((problem) => problem !== 'No total');
  }
}

/** Only records that share an invoice number, or a date, total and name, can be copies. */
function groupKey(record) {
  const { invoice, date, total, name } = record.values;
  const invoiceKey = invoice ? simplify(invoice).replace(/ /g, '') : '';
  return invoiceKey
    ? { key: 'invoice ' + invoiceKey, hasInvoice: true }
    : { key: `row ${date}|${total}|${simplify(name)}`, hasInvoice: false };
}

/**
 * Takes out copies and marks records that are nearly the same.
 * `putBack` holds the ids of rows the person wants to keep.
 */
export function removeCopies(records, fields, ownColumns, putBack) {
  const groups = new Map();
  const removed = [];
  const labelOf = (field) => (fieldLabel(field) || ownColumns.get(field)).toLowerCase();

  for (const record of records) {
    const { key, hasInvoice } = groupKey(record);
    if (!groups.has(key)) groups.set(key, []);
    const group = groups.get(key);
    let isCopy = false;

    for (let i = 0; i < Math.min(group.length, MOST_TO_COMPARE); i++) {
      const earlier = group[i];
      const { matches, differences } = compare(earlier, record, fields);
      const isOtherFile = earlier.sheetId !== record.sheetId;
      const looksTheSame = differences.length === 0 && matches >= MATCHES_NEEDED;

      // Two equal rows in one file without an invoice number may both be real, so those are only marked.
      if (looksTheSame && (hasInvoice || isOtherFile)) {
        if (putBack.has(record.id)) continue;
        const newerIsFuller =
          countFilled(record, fields) > countFilled(earlier, fields) && !putBack.has(earlier.id);
        const kept = newerIsFuller ? record : earlier;
        const copy = newerIsFuller ? earlier : record;
        if (newerIsFuller) group[i] = record;
        fillGaps(kept, copy, fields);
        removed.push({ copy, kept });
        isCopy = true;
        break;
      }

      if (looksTheSame) {
        addProblem(record, `Looks the same as row ${earlier.line}`);
      } else if (hasInvoice && matches >= 2 && isConflict(differences, isOtherFile)) {
        const place = (isOtherFile ? earlier.file + ', ' : '') + 'row ' + earlier.line;
        addProblem(
          record,
          `Same invoice no. as ${place}, but different ${differences.map(labelOf).join(' and ')}`,
        );
      }
    }
    if (!isCopy) group.push(record);
  }

  const copies = new Set(removed.map(({ copy }) => copy.id));
  return { records: records.filter((record) => !copies.has(record.id)), removed };
}

/** One invoice can have several lines in the same file. That is normal, so it is not marked. */
function isConflict(differences, isOtherFile) {
  if (differences.includes('name')) return false;
  if (isOtherFile) return true;
  return (
    !differences.includes('description') && (differences.includes('total') || differences.includes('status'))
  );
}
