// Draws the five tabs: Clean data, To check, Removed, Columns and Options.

import { isOwnColumn, ownColumnId } from '../cleaning/columns.js';
import { FIELDS } from '../cleaning/fields.js';
import { cellContent, trimSpaces } from '../cleaning/text.js';
import { escapeHtml, formatMoney } from './format.js';

const ROWS_PER_PAGE = matchMedia('(max-width: 600px)').matches ? 8 : 25;

export function drawTabs(state, result) {
  const toCheck = result.records.filter(({ problems }) => problems.length).length;
  const tabs = [
    { id: 'clean', title: 'Clean data', count: result.records.length },
    { id: 'check', title: 'To check', count: toCheck },
    { id: 'removed', title: 'Removed', count: result.removed.length },
    { id: 'columns', title: 'Columns' },
    { id: 'options', title: 'Options' },
  ];
  document.getElementById('tabs').innerHTML = tabs
    .map(({ id, title, count }) => {
      const label = count === undefined ? title : `${title} ${count.toLocaleString()}`;
      return `<button role="tab" id="tab-${id}" data-tab="${id}" aria-controls="view" aria-selected="${state.tab === id}">${label}</button>`;
    })
    .join('');
}

/** Draws the open tab. */
export function drawView(state, result) {
  const search = document.getElementById('search');
  const searchText = search.value.trim().toLowerCase();
  search.hidden = state.tab === 'columns' || state.tab === 'options';

  const drawTab = {
    clean: () => drawRecords(state, result, searchText),
    check: () => drawRecords(state, result, searchText),
    removed: () => drawRemoved(state, result, searchText),
    columns: () => drawColumns(state, result),
    options: () => drawOptions(state),
  };
  const { tip, html, pageCount = 1 } = drawTab[state.tab]();
  document.getElementById('tip').textContent = tip;
  document.getElementById('view').innerHTML = html;
  drawPageButtons(state, pageCount);
}

function drawPageButtons(state, pageCount) {
  const isFirst = state.page === 0;
  const isLast = state.page >= pageCount - 1;
  document.getElementById('pager').innerHTML =
    pageCount > 1
      ? `<button data-page="-1" ${isFirst ? 'disabled' : ''}>Previous</button>
         <span>Page ${state.page + 1} of ${pageCount}</span>
         <button data-page="1" ${isLast ? 'disabled' : ''}>Next</button>`
      : '';
}

/** Returns only the rows on the current page, and keeps the page number within range. */
function takePage(state, rows) {
  const pageCount = Math.ceil(rows.length / ROWS_PER_PAGE);
  state.page = Math.max(0, Math.min(state.page, pageCount - 1));
  const start = state.page * ROWS_PER_PAGE;
  return { pageRows: rows.slice(start, start + ROWS_PER_PAGE), pageCount };
}

/** Sorts by one column. Empty cells always go last. */
function sortRecords(records, { field, direction }) {
  const isEmpty = (value) => value === undefined || value === '';
  return [...records].sort((recordA, recordB) => {
    const a = recordA.values[field];
    const b = recordB.values[field];
    if (isEmpty(a) || isEmpty(b)) return isEmpty(a) - isEmpty(b);
    if (typeof a === 'number' && typeof b === 'number') return direction * (a - b);
    return direction * String(a).localeCompare(String(b), undefined, { numeric: true });
  });
}

const sourceCell = ({ file, line }) => `<td data-l="From" class="soft">${escapeHtml(file)}, row ${line}</td>`;

function drawRecords(state, result, searchText) {
  const onlyMarked = state.tab === 'check';
  const matchesSearch = ({ values, file, problems }) =>
    [...Object.values(values), file, ...problems].join(' ').toLowerCase().includes(searchText);

  let records = result.records.filter(
    (record) => (!onlyMarked || record.problems.length) && matchesSearch(record),
  );
  if (state.sort) records = sortRecords(records, state.sort);

  if (!records.length) {
    let tip = 'Add a file to begin.';
    if (searchText) tip = 'No records match your search.';
    else if (onlyMarked) tip = 'Nothing to check.';
    return { tip, html: '' };
  }

  const { pageRows, pageCount } = takePage(state, records);
  const headings = result.columns.map((column) => drawSortHeading(column, state.sort));
  const checkHeading = '<th>Check</th>';
  const html = `
    <table class="stack">
      <thead><tr>
        ${onlyMarked ? checkHeading : ''}${headings.join('')}${onlyMarked ? '' : checkHeading}<th>Action</th><th>From</th>
      </tr></thead>
      <tbody>${pageRows.map((record) => drawRecord(record, result.columns, onlyMarked)).join('')}</tbody>
    </table>`;
  return { tip: 'Click any cell to correct it. Click a heading to sort.', html, pageCount };
}

function drawSortHeading({ field, label }, sort) {
  let order = 'none';
  let arrow = '';
  if (sort?.field === field) {
    order = sort.direction > 0 ? 'ascending' : 'descending';
    arrow = sort.direction > 0 ? ' ↑' : ' ↓';
  }
  return `<th aria-sort="${order}"><button data-sort="${escapeHtml(field)}">${escapeHtml(label)}${arrow}</button></th>`;
}

function drawRecord(record, columns, onlyMarked) {
  const hasProblem = record.problems.length > 0;
  const cells = columns.map((column) => drawCell(record.values[column.field], column, onlyMarked)).join('');
  const problems = `<td class="problem ${hasProblem ? '' : 'is-empty'}" data-l="Check">${escapeHtml(record.problems.join('. '))}</td>`;
  const confirmButton = hasProblem ? '<button data-action="confirm">It\'s fine</button>' : '';
  return `
    <tr data-row="${record.id}" class="${hasProblem ? 'has-problem' : ''}">
      ${onlyMarked ? problems + cells : cells + problems}
      <td class="actions">${confirmButton}<button data-action="remove">Remove</button></td>
      ${sourceCell(record)}
    </tr>`;
}

function drawCell(value, { field, label, type }, onlyMarked) {
  const isNumber = typeof value === 'number';
  const isEmpty = value === undefined || value === '';
  let text = value;
  if (isNumber) text = field === 'quantity' ? value.toLocaleString() : formatMoney(value);

  const classes = [];
  if (isNumber) classes.push('number');
  if (type === 'date') classes.push('date');
  // On a phone, empty cells are hidden, except where the person may want to fill them in.
  if (isEmpty && !onlyMarked) classes.push('is-empty');
  return `<td tabindex="0" class="${classes.join(' ')}" data-l="${escapeHtml(label)}" data-field="${escapeHtml(field)}">${escapeHtml(text)}</td>`;
}

function drawRemoved(state, result, searchText) {
  const rows = result.removed.filter(({ text, reason, file }) =>
    `${text} ${reason} ${file}`.toLowerCase().includes(searchText),
  );
  if (!rows.length) return { tip: 'Nothing here.', html: '' };

  const { pageRows, pageCount } = takePage(state, rows);
  const html = `
    <table class="stack">
      <thead><tr><th>Reason</th><th>What it said</th><th>Action</th><th>From</th></tr></thead>
      <tbody>${pageRows
        .map(
          (row) => `
        <tr data-row="${row.id}">
          <td data-l="Reason">${escapeHtml(row.reason)}</td>
          <td data-l="What it said">${escapeHtml(row.text)}</td>
          <td class="actions"><button data-action="putBack">Put back</button></td>
          ${sourceCell(row)}
        </tr>`,
        )
        .join('')}</tbody>
    </table>`;
  return { tip: 'These rows are not in your report. Put back any that belong there.', html, pageCount };
}

const drawOption = (value, label, isSelected) =>
  `<option value="${escapeHtml(value)}" ${isSelected ? 'selected' : ''}>${escapeHtml(label)}</option>`;

function drawColumns(state, result) {
  if (!state.sheets.length) return { tip: 'Add a file to begin.', html: '' };
  const html = state.sheets
    .map((sheet, i) => {
      const { headingRow, columns } = result.layouts[i];
      return `
        <h3 class="sheet-title">${escapeHtml(sheet.file)} ${escapeHtml(sheet.sheetName)}</h3>
        <div class="grid">
          ${drawHeadingRowPicker(sheet, headingRow)}
          ${columns.map((column) => drawColumnPicker(sheet, column)).join('')}
        </div>`;
    })
    .join('');
  return { tip: 'Pick what each column means. Columns with the same meaning are joined.', html };
}

function drawHeadingRowPicker(sheet, headingRow) {
  const options = sheet.rows.slice(0, 25).map((row, index) => {
    const text = row
      .map((cell) => trimSpaces(cellContent(cell)))
      .filter(Boolean)
      .join(', ');
    return text ? drawOption(index, `Row ${index + 1}: ${text.slice(0, 50)}`, index === headingRow) : '';
  });
  return `
    <label>Headings are on
      <select data-heading-sheet="${sheet.id}">${drawOption(-1, 'No headings', headingRow === -1)}${options.join('')}</select>
    </label>`;
}

function drawColumnPicker(sheet, { index, title, field, example }) {
  const ownId = isOwnColumn(field) ? field : ownColumnId(title, index);
  const options = [
    ...FIELDS.map(({ id, label }) => drawOption(id, label, id === field)),
    drawOption(ownId, 'Keep as its own column', isOwnColumn(field)),
    drawOption('skip', 'Leave out', field === 'skip'),
  ];
  return `
    <label>${escapeHtml(title)}
      <select data-column-sheet="${sheet.id}" data-column="${index}">${options.join('')}</select>
      <span class="soft">${example ? `e.g. ${escapeHtml(example.slice(0, 40))}` : 'Empty'}</span>
    </label>`;
}

function drawOptions({ options }) {
  const html = `
    <div class="grid">
      <label>When 03/04 could be either
        <select id="date-order">
          ${drawOption('dayFirst', 'Day first: 3 April', options.dateOrder === 'dayFirst')}
          ${drawOption('monthFirst', 'Month first: March 4', options.dateOrder === 'monthFirst')}
        </select>
      </label>
      <label>Copies of the same record
        <select id="copies">
          ${drawOption('remove', 'Take them out', options.removeCopies)}
          ${drawOption('keep', 'Leave them all in', !options.removeCopies)}
        </select>
      </label>
    </div>`;
  return { tip: 'The date choice only matters when nothing else in the file settles it.', html };
}
