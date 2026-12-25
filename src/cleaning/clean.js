// The main cleaning run. It goes through these steps:
//   1. Work out what each column means.
//   2. Leave out rows that are not records, such as blank lines and totals.
//   3. Read every cell and write it one way.
//   4. Give each name one spelling.
//   5. Take out copies.
//   6. Add up the totals.
// Nothing disappears silently: every row left out, except blank ones, is listed in `removed`.

import { describeColumns, isOwnColumn, looksLikeData, reportColumns } from './columns.js';
import { removeCopies } from './copies.js';
import { findDateOrder, readDate } from './dates.js';
import { FIELDS, fieldLabel, fieldType } from './fields.js';
import { findDecimalMark, readNumber, roundToCents } from './numbers.js';
import { cellContent, cellCurrency, findCurrency, isFilled, simplify, trimSpaces } from './text.js';
import { addUp } from './totals.js';

const EXAMPLES_TO_KEEP = 12;
const ROUNDING_ALLOWED = 0.021;
const MEANS_EMPTY = /^(-+|–|—|n\/?a|none|null|nil|\?+)$/i;
const TOTAL_LINE =
  /^((grand|sub|sheet|page|month(ly)?|running|overall)[ -]?)?totals?( (amount|due|sales|expenses|for .*|january|february|march|april|may|june|july|august|september|october|november|december|\d{4}|q[1-4]))*\s*:?$/i;

/** What the person changed by hand. Rows are named by their id, such as "sheet1:14". */
export const noCorrections = () => ({
  edits: {}, // { rowId: { field: 'new value' } }
  putBack: [], // removed rows that should stay after all
  confirmed: [], // marked rows the person says are fine
  removed: [], // rows the person took out
  columnChoices: {}, // { sheetId: { columnIndex: field } }
  headingRows: {}, // { sheetId: rowIndex }
});

/** Counts the fixes and remembers a few examples to show. */
function createFixLog() {
  const counts = { dates: 0, numbers: 0, spaces: 0, names: 0, workedOut: 0 };
  const examples = { dates: [], numbers: [], spaces: [], names: [], workedOut: [] };
  return {
    counts,
    examples,
    add(kind, before, after) {
      counts[kind]++;
      const list = examples[kind];
      const isNew = !list.some((example) => example.before === before);
      if (list.length < EXAMPLES_TO_KEEP && isNew) list.push({ before, after });
    },
  };
}

/**
 * Cleans one or more sheets.
 * sheets:      [{ id, file, sheetName, rows }]
 * options:     { dateOrder: 'dayFirst' | 'monthFirst', removeCopies: true | false }
 * corrections: see noCorrections()
 */
export function cleanSheets(sheets, options = {}, corrections = noCorrections()) {
  const log = createFixLog();
  const run = {
    log,
    options,
    edits: corrections.edits,
    putBack: new Set(corrections.putBack),
    removedByHand: new Set(corrections.removed),
    ownColumns: new Map(), // columns we don't recognize: id -> label
    records: [],
    removed: [],
    notes: [],
    leftOut: { copies: 0, totalLines: 0, headings: 0, blankLines: 0, sectionTitles: 0 },
    rowsRead: 0,
  };

  const layouts = sheets.map((sheet) => {
    const layout = describeColumns({
      rows: sheet.rows,
      headingRow: corrections.headingRows[sheet.id],
      columnChoices: corrections.columnChoices[sheet.id],
    });
    readSheet(sheet, layout, run);
    return layout;
  });

  useOneSpelling(run.records, log);

  let { records } = run;
  if (options.removeCopies !== false) records = takeOutCopies(run);

  const confirmed = new Set(corrections.confirmed);
  for (const record of records) if (confirmed.has(record.id)) record.problems = [];

  addNotesAboutTotals(records, run.notes);

  return {
    records,
    removed: run.removed,
    columns: reportColumns(records, run.ownColumns),
    layouts,
    notes: run.notes,
    leftOut: run.leftOut,
    rowsRead: run.rowsRead,
    fixCount: Object.values(log.counts).reduce((sum, count) => sum + count, 0),
    workedOutCount: log.counts.workedOut,
    examples: log.examples,
    totals: addUp(records),
  };
}

/** Reads all rows of one sheet into run.records and run.removed. */
function readSheet(sheet, { headingRow, columns }, run) {
  const place = sheet.sheetName ? `${sheet.file} / ${sheet.sheetName}` : sheet.file;
  const dataRows = sheet.rows.slice(headingRow + 1);
  const columnOf = {};
  for (const column of columns) {
    if (column.field !== 'skip') columnOf[column.field] = column;
    if (isOwnColumn(column.field) && !run.ownColumns.has(column.field))
      run.ownColumns.set(column.field, column.label);
  }

  const cellsOf = (field) =>
    columnOf[field] ? dataRows.map((row) => cellContent(row[columnOf[field].index])) : [];
  const dateStyle = findDateOrder(cellsOf('date'), run.options.dateOrder ?? 'dayFirst');
  const decimalMark = findDecimalMark(['unit', 'net', 'tax', 'total'].flatMap(cellsOf));

  if (headingRow < 0) {
    run.notes.push(`${place}: no headings found, so columns are named by letter. Match them under Columns.`);
  } else if (!columnOf.total && !columnOf.net) {
    run.notes.push(`${place}: no total or amount column found. Match it under Columns if there is one.`);
  }
  if (dateStyle.isGuess) {
    const order = dateStyle.order === 'monthFirst' ? 'month' : 'day';
    run.notes.push(
      `${place}: dates like 03/04 could be read two ways. They were read ${order} first. You can switch this under Options.`,
    );
  }

  const headingText = headingRow >= 0 ? rowAsText(sheet.rows[headingRow]) : null;

  dataRows.forEach((row, index) => {
    const line = headingRow + 2 + index; // The row number people see in Excel.
    const id = `${sheet.id}:${line}`;
    const texts = row.filter(isFilled).map((cell) => trimSpaces(cellContent(cell)));
    if (texts.length === 0) {
      run.leftOut.blankLines++;
      return;
    }
    run.rowsRead++;

    const edits = run.edits[id] ?? {};
    const cellFor = (field) =>
      field in edits ? edits[field] : columnOf[field] ? row[columnOf[field].index] : '';

    const reason = whyNotARecord({ id, row, texts, cellFor, headingText, columnCount: columns.length }, run);
    if (reason) {
      run.removed.push({ id, file: place, line, reason, text: texts.join(' | ') });
      return;
    }
    const record = { id, sheetId: sheet.id, file: place, line, values: {}, problems: [] };
    const fields = new Set([...columns.map((column) => column.field), ...Object.keys(edits)]);
    fields.delete('skip');
    readRecord(record, { fields, cellFor, columnOf, dateStyle, decimalMark }, run.log);
    run.records.push(record);
  });
}

const rowAsText = (row) => row.map((cell) => simplify(cellContent(cell))).join('|');

/** Returns the reason to leave a row out, or '' if it is a real record. */
function whyNotARecord({ id, row, texts, cellFor, headingText, columnCount }, run) {
  if (run.removedByHand.has(id)) return 'You removed this row';
  if (run.putBack.has(id)) return '';

  if (headingText && rowAsText(row) === headingText) {
    run.leftOut.headings++;
    return 'Headings repeated in the middle';
  }

  const invoice = cellFor('invoice');
  const hasInvoice = isFilled(invoice) && !TOTAL_LINE.test(trimSpaces(cellContent(invoice)));
  if (texts.some((text) => TOTAL_LINE.test(text)) && !isFilled(cellFor('date')) && !hasInvoice) {
    run.leftOut.totalLines++;
    return 'A total line, not a record';
  }

  if (texts.length === 1 && columnCount >= 4 && !looksLikeData(texts[0])) {
    run.leftOut.sectionTitles++;
    return 'A note or section title';
  }
  return '';
}

/** Reads every cell of one row into record.values, and lists doubts in record.problems. */
function readRecord(record, { fields, cellFor, columnOf, dateStyle, decimalMark }, log) {
  const { values, problems } = record;
  let currency = '';

  for (const field of fields) {
    const cell = cellFor(field);
    const content = cellContent(cell);
    const text = trimSpaces(content);
    const type = fieldType(field);

    if (text === '') continue;
    if (MEANS_EMPTY.test(text)) {
      if (type === 'text' && text.length > 1) values[field] = text;
      continue;
    }

    // If a cell can't be read, its text is kept so the person can see what it said.
    values[field] = text;

    if (type === 'date') {
      const date = readDate(content, dateStyle.order);
      if (!date) {
        problems.push('Date not readable');
        continue;
      }
      values[field] = date.value;
      if (date.unsure && dateStyle.isMixed) problems.push('Date could be read two ways');
      if (text !== date.value) log.add('dates', text, date.value);
    } else if (type === 'number') {
      currency ||=
        findCurrency(typeof content === 'string' ? content : '') ||
        cellCurrency(cell) ||
        columnOf[field]?.currency ||
        '';
      const number = readNumber(content, decimalMark);
      if (!number) {
        problems.push(`${fieldLabel(field)} is not a number`);
        continue;
      }
      values[field] = number.value;
      if (number.unsure) problems.push(`${fieldLabel(field)} could be read two ways`);
      const written = number.value.toFixed(2);
      if (typeof content === 'string' && text !== String(number.value) && text !== written)
        log.add('numbers', text, written);
    } else if (type === 'currency') {
      values[field] = findCurrency(text) || text.toUpperCase();
    } else if (typeof content === 'string' && content !== text) {
      log.add('spaces', content, text);
    }
  }

  if (currency && !values.currency) values.currency = currency;
  checkTotal(record, log);
  if (values.total === undefined && (columnOf.total || columnOf.net)) problems.push('No total');
  if (values.date === undefined && columnOf.date) problems.push('No date');
}

/** Works out a missing total when the other columns give it, and checks one that is there. */
function checkTotal({ values, problems }, log) {
  const { net, tax, quantity, unit, total } = values;
  const areNumbers = (...items) => items.every((item) => typeof item === 'number');

  if (total === undefined && areNumbers(net, tax)) {
    values.total = roundToCents(net + tax);
    log.add('workedOut', 'Net + tax', values.total.toFixed(2));
  } else if (total === undefined && net === undefined && tax === undefined && areNumbers(quantity, unit)) {
    values.total = roundToCents(quantity * unit);
    log.add('workedOut', 'Quantity × price', values.total.toFixed(2));
  } else if (areNumbers(net, tax, total) && Math.abs(net + tax - total) > ROUNDING_ALLOWED) {
    problems.push('Net plus tax does not equal the total');
  }
}

/** Makes "ACME LTD", "acme ltd." and "Acme Ltd" the same. Different spellings are left alone. */
function useOneSpelling(records, log) {
  const groupOf = (name) => simplify(name) || name;
  const hasMixedCase = (name) => name !== name.toUpperCase() && name !== name.toLowerCase();

  for (const { id: field } of FIELDS.filter(({ type }) => type === 'name')) {
    const groups = new Map(); // simple form -> { spelling: how often it is used }
    for (const { values } of records) {
      if (!values[field]) continue;
      const group = groupOf(values[field]);
      if (!groups.has(group)) groups.set(group, new Map());
      const spellings = groups.get(group);
      spellings.set(values[field], (spellings.get(values[field]) ?? 0) + 1);
    }

    // Prefer normal capitals over ALL CAPS, then the spelling used most.
    const best = new Map();
    for (const [group, spellings] of groups) {
      const ranked = [...spellings].sort(
        ([a, usedA], [b, usedB]) => hasMixedCase(b) - hasMixedCase(a) || usedB - usedA,
      );
      best.set(group, ranked[0][0]);
    }

    for (const { values } of records) {
      if (!values[field]) continue;
      const chosen = best.get(groupOf(values[field]));
      if (chosen === values[field]) continue;
      log.add('names', values[field], chosen);
      values[field] = chosen;
    }
  }
}

function takeOutCopies(run) {
  const fields = [...FIELDS.map(({ id }) => id), ...run.ownColumns.keys()];
  const { records, removed } = removeCopies(run.records, fields, run.ownColumns, run.putBack);
  run.leftOut.copies = removed.length;
  for (const { copy, kept } of removed) {
    run.removed.push({
      id: copy.id,
      file: copy.file,
      line: copy.line,
      reason: `Copy of ${kept.file}, row ${kept.line}`,
      text: fields
        .map((field) => copy.values[field])
        .filter((value) => value !== undefined)
        .join(' | '),
    });
  }
  return records;
}

function addNotesAboutTotals(records, notes) {
  const isRepeat = ({ problems }) =>
    problems.some((problem) => /^(Same invoice|Looks the same)/.test(problem));
  const repeats = records.filter(isRepeat).length;
  if (repeats === 1) {
    notes.push(
      '1 record looks like a repeat of another, but not exactly. It is counted in the totals until you remove it.',
    );
  } else if (repeats > 1) {
    notes.push(
      `${repeats} records look like a repeat of another, but not exactly. They are counted in the totals until you remove them.`,
    );
  }

  const counted = records.filter(({ values }) => typeof values.total === 'number');
  const currencies = new Set(counted.map(({ values }) => values.currency ?? ''));
  if (currencies.size > 1 && currencies.has(''))
    notes.push('Some rows give no currency. They are added up on their own.');
}
