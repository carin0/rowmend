// Turns the clean result into an Excel file, a CSV file, or text to copy.

const BLUE = 'FF1240E0';
const YELLOW = 'FFFFE3A3';
const MONEY_FORMAT = '#,##0.00;[Red]-#,##0.00';

function reportRows({ records, columns }) {
  const headings = [...columns.map(({ label }) => label), 'Check', 'Source file', 'Source row'];
  const rows = records.map(({ values, problems, file, line }) => [
    ...columns.map(({ field }) => values[field] ?? ''),
    problems.join('; '),
    file,
    line,
  ]);
  return { headings, rows };
}

/**
 * Text that starts with = or + can run as a formula when a CSV file is opened in Excel.
 * An apostrophe in front keeps it as text. Numbers are left alone.
 */
function preventFormula(value) {
  const couldBeFormula = typeof value === 'string' && /^[=+\-@\t\r]/.test(value);
  const isNumberOrPhone = /^[+-]?[\d\s().-]+$/.test(value);
  return couldBeFormula && !isNumberOrPhone ? `'${value}` : String(value);
}

export function toCsv(result) {
  const { headings, rows } = reportRows(result);
  const toCell = (value) => {
    const text = preventFormula(value);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  // The first character tells Excel that the file is UTF-8, so accents show correctly.
  return '\ufeff' + [headings, ...rows].map((row) => row.map(toCell).join(',')).join('\r\n');
}

/** Text with tabs between cells. It pastes neatly into Excel and Google Sheets. */
export function toPasteText(result) {
  const { headings, rows } = reportRows(result);
  const toCell = (value) => preventFormula(value).replace(/\t|\r?\n/g, ' ');
  return [headings, ...rows].map((row) => row.map(toCell).join('\t')).join('\n');
}

const solidFill = (color) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: color } });

function styleHeadings(row) {
  row.height = 20;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = solidFill(BLUE);
    cell.alignment = { vertical: 'middle' };
  });
}

/** Builds the Excel report: Summary, Clean data, To check and Removed rows. */
export function toWorkbook(ExcelJS, result, { fileCount, isSample }) {
  const workbook = new ExcelJS.Workbook();
  addSummarySheet(workbook, result, { fileCount, isSample });

  const { headings, rows } = reportRows(result);
  const checkColumn = result.columns.length;
  addTableSheet(workbook, 'Clean data', headings, rows, result.columns);
  addTableSheet(
    workbook,
    'To check',
    headings,
    rows.filter((row) => row[checkColumn]),
    result.columns,
  );
  addTableSheet(
    workbook,
    'Removed rows',
    ['Reason', 'What it said', 'Source file', 'Source row'],
    result.removed.map(({ reason, text, file, line }) => [reason, text, file, line]),
  );
  return workbook;
}

function addSummarySheet(workbook, result, { fileCount, isSample }) {
  const sheet = workbook.addWorksheet('Summary');
  sheet.columns = [{ width: 36 }, { width: 18 }, { width: 12 }];
  sheet.addRow(['Clean report']).font = { bold: true, size: 18, color: { argb: BLUE } };

  const toCheck = result.records.filter(({ problems }) => problems.length).length;
  sheet.addRow([
    `${result.records.length} records from ${fileCount} file${fileCount === 1 ? '' : 's'}, ${toCheck} to check`,
  ]);
  if (isSample) {
    sheet.addRow(['Made with sample data. All names and amounts are invented.']).font = { italic: true };
  }
  sheet.addRow([]);

  for (const total of result.totals) {
    addTotalsTable(sheet, 'Month', total.months, total);
    addTotalsTable(sheet, 'Customer or supplier', total.names, total);
  }
  for (const note of result.notes) sheet.addRow([`Note: ${note}`]);
}

function addTotalsTable(sheet, title, groups, { currency, sum, count }) {
  styleHeadings(sheet.addRow([title, currency ? `Total ${currency}` : 'Total', 'Records']));
  for (const group of groups) {
    sheet.addRow([group.label, group.sum, group.count]).getCell(2).numFmt = MONEY_FORMAT;
  }
  const lastRow = sheet.addRow(['Total', sum, count]);
  lastRow.font = { bold: true };
  lastRow.getCell(2).numFmt = MONEY_FORMAT;
  lastRow.eachCell((cell) => (cell.border = { top: { style: 'thin' } }));
  sheet.addRow([]);
}

function addTableSheet(workbook, name, headings, rows, columns = []) {
  const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  styleHeadings(sheet.addRow(headings));
  const isDate = (value, column) => column?.type === 'date' && /^\d{4}-\d\d-\d\d$/.test(value);

  for (const row of rows) {
    // Real Excel dates can be sorted and filtered. Empty cells stay truly empty.
    const cells = row.map((value, i) =>
      isDate(value, columns[i]) ? new Date(`${value}T00:00:00Z`) : value === '' ? null : value,
    );
    const sheetRow = sheet.addRow(cells);
    columns.forEach(({ field, type }, i) => {
      if (type === 'date') sheetRow.getCell(i + 1).numFmt = 'yyyy-mm-dd';
      if (type === 'number' && field !== 'quantity') sheetRow.getCell(i + 1).numFmt = MONEY_FORMAT;
    });
    const hasProblem = columns.length > 0 && row[columns.length];
    if (hasProblem) sheetRow.getCell(columns.length + 1).fill = solidFill(YELLOW);
  }

  headings.forEach((heading, i) => {
    const longest = Math.max(8, heading.length, ...rows.slice(0, 200).map((row) => String(row[i]).length));
    sheet.getColumn(i + 1).width = Math.min(46, longest + 3);
  });
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: headings.length } };
}
