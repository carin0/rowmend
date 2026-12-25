// Checks the cleaning rules. Run with: npm test

import ExcelJS from 'exceljs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { cleanSheets, noCorrections } from '../src/cleaning/clean.js';
import { readDate } from '../src/cleaning/dates.js';
import { readNumber } from '../src/cleaning/numbers.js';
import { decodeText, readCsvText, readWorkbook } from '../src/read-files.js';
import { SAMPLE_FILES } from '../src/sample-files.js';
import { toCsv, toWorkbook } from '../src/write-report.js';

const sheet = (csv, id = 'a') => ({ id, file: `${id}.csv`, sheetName: '', rows: readCsvText(csv) });
const clean = (...csvFiles) => cleanSheets(csvFiles.map((csv, i) => sheet(csv, 'abc'[i])));
const number = (text, decimalMark) => readNumber(text, decimalMark)?.value;
const date = (text, order = 'dayFirst') => readDate(text, order)?.value;

test('reads amounts in many styles', () => {
  assert.equal(number('€1.234,56'), 1234.56);
  assert.equal(number('$1,234.56'), 1234.56);
  assert.equal(number('1 234,50 EUR'), 1234.5);
  assert.equal(number("1'200.00"), 1200);
  assert.equal(number('(45.00)'), -45);
  assert.equal(number('45-'), -45);
  assert.equal(number('1,234,567'), 1234567);
  assert.equal(number('0.125'), 0.125);
});

test('uses the rest of the file to read 1.234', () => {
  assert.equal(number('1.234', 'comma'), 1234);
  assert.equal(number('1.234', 'dot'), 1.234);
});

test('does not guess when an amount is not a number', () => {
  assert.equal(number('tbc'), undefined);
  assert.equal(number('21%'), undefined);
});

test('reads dates in many styles', () => {
  assert.equal(date('03/04/2026'), '2026-04-03');
  assert.equal(date('03/04/2026', 'monthFirst'), '2026-03-04');
  assert.equal(date('13/04/2026', 'monthFirst'), '2026-04-13');
  assert.equal(date('March 3rd, 2026'), '2026-03-03');
  assert.equal(date('3-Mar-26'), '2026-03-03');
  assert.equal(date('2026-01-05T10:00:00Z'), '2026-01-05');
  assert.equal(date(46027), '2026-01-05');
});

test('rejects days that do not exist', () => assert.equal(date('2026-02-30'), undefined));

test('notes when nothing settles the date order', () => {
  assert.equal(clean('Date,Amount\n03/04/2026,5').notes.length, 1);
});

test('reads quoted cells and other separators', () => {
  assert.deepEqual(readCsvText('a;b\n"x;1";"he said ""hi"""'), [
    ['a', 'b'],
    ['x;1', 'he said "hi"'],
  ]);
  assert.deepEqual(readCsvText('a\tb\r\n1\t2'), [
    ['a', 'b'],
    ['1', '2'],
  ]);
});

test('keeps the separate lines of one invoice', () => {
  const { records } = clean(
    'Invoice,Date,Item,Amount\n1,2026-01-01,Pot,5\n1,2026-01-01,Soil,5\n1,2026-01-01,Soil,5',
  );
  assert.equal(records.length, 2);
  assert.deepEqual(records[1].problems, []);
});

test('without an invoice number, only removes copies from another file', () => {
  const oneRow = 'Date,Name,Amount\n2026-01-01,Bo,5';
  assert.equal(clean(`${oneRow}\n2026-01-01,Bo,5`).records.length, 2);
  assert.equal(clean(oneRow, oneRow).records.length, 1);
});

test('keeps leading zeros in invoice numbers', () => {
  assert.equal(clean('Invoice,Amount\n00042,5').records[0].values.invoice, '00042');
});

test('never adds different currencies together', () => {
  const { totals } = clean('Date,Name,Amount\n2026-01-01,A,€5\n2026-01-02,B,£6');
  assert.deepEqual(
    totals.map(({ currency, sum }) => [currency, sum]),
    [
      ['EUR', 5],
      ['GBP', 6],
    ],
  );
});

test('reads Amount as the price before tax when there is also a Total', () => {
  const [{ values }] = clean('Date,Amount,Tax,Total\n2026-01-01,100,21,121').records;
  assert.deepEqual([values.net, values.tax, values.total], [100, 21, 121]);
});

test('leaves out total lines, but not companies called Total', () => {
  assert.equal(clean('Date,Vendor,Amount\n2026-01-01,Total,5\n,Grand total,5').records.length, 1);
});

test('uses corrections made by hand', () => {
  const corrections = { ...noCorrections(), edits: { 'a:2': { total: '12,50' } }, putBack: ['a:3'] };
  const { records } = cleanSheets([sheet('Date,Name,Amount\n2026-01-01,A,tbc\nTotal,,5')], {}, corrections);
  assert.equal(records.length, 2);
  assert.equal(records[0].values.total, 12.5);
});

test('stops text in a CSV report from running as a formula', () => {
  const csv = toCsv(clean('Date,Name,Amount\n2026-01-01,"=HYPERLINK(1)",-5'));
  assert.ok(csv.includes("'=HYPERLINK"));
  assert.ok(csv.includes(',-5,'));
});

test('cleans the sample files', async () => {
  const sheets = [];
  for (const [i, { file, sheetName = '', rows }] of SAMPLE_FILES.entries()) {
    const data = fs.readFileSync(new URL(`../samples/${file}`, import.meta.url));
    if (!rows) {
      sheets.push({ id: `s${i}`, file, sheetName, rows: readCsvText(decodeText(data)) });
      continue;
    }
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(data);
    sheets.push({ id: `s${i}`, file, sheetName, rows: readWorkbook(workbook).sheets[0].rows });
    assert.deepEqual(sheets.at(-1).rows, rows);
  }

  const result = cleanSheets(sheets);
  const marked = result.records.filter(({ problems }) => problems.length).map(({ values }) => values.invoice);
  assert.equal(result.records.length, 20);
  assert.equal(result.removed.length, 5);
  assert.equal(result.records.length + result.removed.length, result.rowsRead);
  assert.deepEqual(
    result.totals.map(({ currency, sum }) => [currency, sum]),
    [['EUR', 9614.95]],
  );
  assert.deepEqual(marked, ['INV-1008', 'INV-1014', 'INV-1005', 'INV-1018']);

  const report = toWorkbook(ExcelJS, result, { fileCount: 3, isSample: true });
  assert.ok((await report.xlsx.writeBuffer()).byteLength > 5000);
  assert.deepEqual(
    report.worksheets.map(({ name }) => name),
    ['Summary', 'Clean data', 'To check', 'Removed rows'],
  );
});
