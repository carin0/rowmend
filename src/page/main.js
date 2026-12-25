// Starts the page and responds to clicks, dropped files and typing.
//
// How it fits together: everything the page needs to know is in `state`.
// Each action changes `state` and calls refresh(), which cleans the files again
// and redraws the page. The original files are never changed.

import { cleanSheets, noCorrections } from '../cleaning/clean.js';
import { readCsvText, readFile } from '../read-files.js';
import { SAMPLE_FILES } from '../sample-files.js';
import { toCsv, toPasteText, toWorkbook } from '../write-report.js';
import { todayAsText } from './format.js';
import { countFiles, drawOverview, drawTimeSaved, TIME_SETTINGS } from './overview.js';
import { drawTabs, drawView } from './results.js';
import { saveFile } from './save-file.js';

const EXCEL_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const TIME_STORAGE_KEY = 'rowmend-time-settings';
const MOST_UNDO_STEPS = 100;

const element = (id) => document.getElementById(id);
const showMessage = (text) => (element('message').textContent = text);

const state = {
  sheets: [],
  isSample: false,
  corrections: noCorrections(),
  history: [], // earlier corrections, for Undo
  options: {
    dateOrder: /^en-US/i.test(navigator.language) ? 'monthFirst' : 'dayFirst',
    removeCopies: true,
  },
  tab: 'clean',
  sort: null, // { field, direction }, where direction is 1 or -1
  page: 0,
};
let result;
let sheetCounter = 0;
let isReading = false;

function refresh() {
  result = cleanSheets(state.sheets, state.options, state.corrections);
  drawOverview(state, result);
  drawTabs(state, result);
  drawView(state, result);
}

// ---------- Files ----------

const addId = (sheet) => ({ id: `sheet${++sheetCounter}`, ...sheet });

function startWith(sheets, isSample) {
  Object.assign(state, {
    sheets,
    isSample,
    corrections: noCorrections(),
    history: [],
    tab: 'clean',
    sort: null,
    page: 0,
  });
  element('search').value = '';
  showMessage('');
  refresh();
}

function loadSamples() {
  const sheets = SAMPLE_FILES.map(({ file, sheetName = '', rows, text }) =>
    addId({ file, sheetName, rows: rows ?? readCsvText(text) }),
  );
  startWith(sheets, true);
}

async function addFiles(files) {
  if (isReading || !files.length) return;
  isReading = true;
  const newSheets = [];
  const warnings = [];

  for (const file of files) {
    showMessage(`Reading ${file.name}`);
    try {
      const { sheets, warning } = await readFile(file, window.ExcelJS);
      newSheets.push(...sheets.map(addId));
      if (warning) warnings.push(warning);
    } catch (error) {
      warnings.push(`${file.name} ${error.message}.`);
    }
  }
  isReading = false;
  element('file-input').value = '';

  if (newSheets.length) {
    if (state.isSample) startWith(newSheets, false);
    else {
      state.sheets.push(...newSheets);
      state.page = 0;
      refresh();
    }
  }
  const success = newSheets.length ? 'Done. Check the marked rows, then download.' : '';
  showMessage(warnings.join(' ') || success);
}

// ---------- Corrections ----------

/** Changes the corrections in a way that Undo can take back. */
function correct(change) {
  state.history.push(structuredClone(state.corrections));
  if (state.history.length > MOST_UNDO_STEPS) state.history.shift();
  change(state.corrections);
  refresh();
}

function undo() {
  if (!state.history.length) return;
  state.corrections = state.history.pop();
  refresh();
}

const without = (list, id) => list.filter((item) => item !== id);

const rowActions = {
  confirm: (rowId) => correct((corrections) => corrections.confirmed.push(rowId)),
  remove: (rowId) =>
    correct((corrections) => {
      corrections.removed.push(rowId);
      corrections.putBack = without(corrections.putBack, rowId);
    }),
  putBack: (rowId) =>
    correct((corrections) => {
      corrections.putBack.push(rowId);
      corrections.removed = without(corrections.removed, rowId);
    }),
};

/** Turns a table cell into a text box until the person presses Enter or clicks away. */
function editCell(cell) {
  const rowId = cell.closest('tr').dataset.row;
  const { field, l: label } = cell.dataset;
  const oldValue = String(result.records.find(({ id }) => id === rowId)?.values[field] ?? '');
  let isFinished = false;

  const input = document.createElement('input');
  input.type = 'text';
  input.value = oldValue;
  input.setAttribute('aria-label', label);
  cell.replaceChildren(input);
  input.focus();
  input.select();

  const finish = (shouldSave) => {
    if (isFinished) return;
    isFinished = true;
    const newValue = input.value.trim();
    if (!shouldSave || newValue === oldValue) {
      drawView(state, result);
      return;
    }
    correct(({ edits }) => {
      edits[rowId] ??= {};
      edits[rowId][field] = newValue;
    });
  };
  input.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Enter') finish(true);
    if (event.key === 'Escape') finish(false);
  });
  // The short wait lets a click on another button work before the table is redrawn.
  input.addEventListener('blur', () => setTimeout(() => finish(true), 150));
}

function chooseColumn(sheetId, columnIndex, field) {
  correct(({ columnChoices }) => {
    columnChoices[sheetId] ??= {};
    const choices = columnChoices[sheetId];
    // Two columns can't have the same meaning, so an earlier choice gives way.
    for (const index of Object.keys(choices)) {
      if (choices[index] === field && field !== 'skip') delete choices[index];
    }
    choices[columnIndex] = field;
  });
}

function chooseHeadingRow(sheetId, rowIndex) {
  correct(({ headingRows, columnChoices }) => {
    headingRows[sheetId] = rowIndex;
    delete columnChoices[sheetId]; // The columns may be different now.
  });
}

/** First click sorts up, the second down, and the third goes back to the file's order. */
function sortBy(field) {
  const { sort } = state;
  if (sort?.field !== field) state.sort = { field, direction: 1 };
  else state.sort = sort.direction > 0 ? { field, direction: -1 } : null;
  drawView(state, result);
}

// ---------- Downloads ----------

async function download(extension, type, makeContent) {
  const name = `${state.isSample ? 'SAMPLE ' : ''}clean report ${todayAsText()}.${extension}`;
  showMessage('Getting your file ready');
  try {
    const wasSaved = await saveFile(name, type, await makeContent());
    showMessage(
      wasSaved
        ? `Your report is ready: ${name}`
        : 'Downloads are not available in this view. Use Copy table and paste it into a spreadsheet.',
    );
  } catch {
    showMessage('The file was not saved. You can try again, or use Copy table.');
  }
}

const makeExcelFile = () =>
  toWorkbook(window.ExcelJS, result, {
    fileCount: countFiles(state.sheets),
    isSample: state.isSample,
  }).xlsx.writeBuffer();

async function copyTable() {
  try {
    await navigator.clipboard.writeText(toPasteText(result));
    showMessage('Copied. Paste it into Excel or Google Sheets.');
  } catch {
    showMessage('Your browser blocked copying. Use a download button instead.');
  }
}

// ---------- Time settings, remembered on this device ----------

function saveTimeSettings() {
  try {
    localStorage.setItem(TIME_STORAGE_KEY, JSON.stringify(TIME_SETTINGS.map((id) => element(id).value)));
  } catch {
    // Some browsers block storage. The page works without it.
  }
}

function restoreTimeSettings() {
  try {
    const values = JSON.parse(localStorage.getItem(TIME_STORAGE_KEY)) ?? [];
    values.forEach((value, i) => (element(TIME_SETTINGS[i]).value = value));
  } catch {
    // Keep the starting values.
  }
}

// ---------- Connecting buttons to actions ----------

element('file-input').addEventListener('change', (event) => addFiles([...event.target.files]));
element('start-empty').addEventListener('click', () => startWith([], false));
element('load-samples').addEventListener('click', loadSamples);
element('undo').addEventListener('click', undo);
element('download-excel').addEventListener('click', () => download('xlsx', EXCEL_TYPE, makeExcelFile));
element('download-csv').addEventListener('click', () => download('csv', 'text/csv', () => toCsv(result)));
element('copy-table').addEventListener('click', copyTable);

element('search').addEventListener('input', () => {
  state.page = 0;
  drawView(state, result);
});

element('time-settings').addEventListener('input', () => {
  drawTimeSaved(state, result);
  saveTimeSettings();
});

element('files').addEventListener('click', (event) => {
  const { removeSheet } = event.target.dataset;
  if (!removeSheet) return;
  state.sheets = state.sheets.filter(({ id }) => id !== removeSheet);
  if (!state.sheets.length) state.isSample = false;
  refresh();
});

element('tabs').addEventListener('click', (event) => {
  const { tab } = event.target.dataset;
  if (!tab) return;
  Object.assign(state, { tab, page: 0 });
  drawTabs(state, result);
  drawView(state, result);
  element(`tab-${tab}`).focus();
});

element('tabs').addEventListener('keydown', (event) => {
  if (event.key === 'ArrowRight') event.target.nextElementSibling?.click();
  if (event.key === 'ArrowLeft') event.target.previousElementSibling?.click();
});

element('pager').addEventListener('click', (event) => {
  const step = Number(event.target.dataset.page);
  if (!step) return;
  state.page += step;
  drawView(state, result);
  element('results').scrollIntoView();
});

element('view').addEventListener('click', (event) => {
  const { sort, action } = event.target.dataset;
  if (sort) return sortBy(sort);
  if (action) return rowActions[action](event.target.closest('tr').dataset.row);
  const cell = event.target.closest('td[data-field]');
  if (cell && !cell.querySelector('input')) editCell(cell);
});

element('view').addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || !event.target.matches('td[data-field]')) return;
  event.preventDefault();
  editCell(event.target);
});

element('view').addEventListener('change', (event) => {
  const { id, value, dataset } = event.target;
  if (dataset.headingSheet) chooseHeadingRow(dataset.headingSheet, Number(value));
  else if (dataset.columnSheet) chooseColumn(dataset.columnSheet, dataset.column, value);
  else if (id === 'date-order') {
    state.options.dateOrder = value;
    refresh();
  } else if (id === 'copies') {
    state.options.removeCopies = value === 'remove';
    refresh();
  }
});

// Files can be dropped anywhere on the page.
const hasFiles = (event) => event.dataTransfer?.types.includes('Files');
const highlightDropArea = (isOver) => element('drop-area').classList.toggle('is-over', isOver);

addEventListener('dragover', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  highlightDropArea(true);
});
addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) highlightDropArea(false);
});
addEventListener('drop', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  highlightDropArea(false);
  addFiles([...event.dataTransfer.files]);
});

restoreTimeSettings();
loadSamples();
