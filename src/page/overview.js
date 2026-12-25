// Draws everything around the table: the file list, the figures, the totals and the time saved.

import { estimateTimeSaved } from '../cleaning/totals.js';
import { escapeHtml, formatCount, formatMinutes, formatMoney } from './format.js';

const element = (id) => document.getElementById(id);
const MONTHS_TO_SHOW = 12;
const NAMES_TO_SHOW = 8;

export const TIME_SETTINGS = [
  'minutes-per-file',
  'seconds-per-row',
  'minutes-per-check',
  'times-per-month',
  'hourly-cost',
];

export const countFiles = (sheets) => new Set(sheets.map(({ file }) => file)).size;
const countMarked = (records) => records.filter(({ problems }) => problems.length).length;

export function drawOverview(state, result) {
  drawFiles(state);
  drawFigures(result);
  drawFixes(state, result);
  drawTotals(result);
  drawTimeSaved(state, result);
  element('notes').innerHTML = result.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join('');
  element('undo').disabled = !state.history.length;
}

function drawFiles({ sheets, isSample }) {
  let title = 'Your files';
  if (isSample) title = 'Sample data, all made up. Your own files replace it.';
  if (!sheets.length) title = 'No files yet.';
  element('files-title').textContent = title;
  element('files').innerHTML = sheets
    .map(({ id, file, sheetName }) => {
      const name = `${escapeHtml(file)} <span class="soft">${escapeHtml(sheetName)}</span>`;
      const label = `Remove ${escapeHtml(file)} ${escapeHtml(sheetName)}`;
      return `<li><span>${name}</span><button class="link-button" data-remove-sheet="${id}" aria-label="${label}">Remove</button></li>`;
    })
    .join('');
}

function drawFigures({ records }) {
  element('record-count').textContent = records.length.toLocaleString();
  element('check-count').textContent = countMarked(records).toLocaleString();
  for (const id of ['download-excel', 'download-csv', 'copy-table']) element(id).disabled = !records.length;
}

function drawFixes({ sheets }, { fixCount, examples, leftOut, workedOutCount }) {
  element('fixes-title').textContent = sheets.length
    ? `${formatCount(fixCount, 'cell')} fixed, for example`
    : 'Fixes will show here';

  const chosen = [
    ...examples.dates.slice(0, 2),
    ...examples.numbers.slice(0, 2),
    ...examples.names.slice(0, 2),
    ...examples.spaces.slice(0, 1),
  ].slice(0, 6);
  element('fixes').innerHTML = chosen
    .map(({ before, after }) => {
      const [from, to] = [before, after].map((text) => escapeHtml(text.slice(0, 80)));
      return `<del>${from}</del><span aria-label="became">→</span><b>${to}</b>`;
    })
    .join('');

  const parts = [
    [leftOut.copies, 'copy', 'copies'],
    [leftOut.totalLines, 'total line'],
    [leftOut.headings, 'repeated heading'],
    [leftOut.blankLines, 'blank line'],
    [leftOut.sectionTitles, 'note'],
  ].filter(([count]) => count > 0);
  const sentences = [];
  if (parts.length) sentences.push(`Taken out: ${parts.map((part) => formatCount(...part)).join(', ')}.`);
  if (workedOutCount)
    sentences.push(`${formatCount(workedOutCount, 'missing total')} worked out from other columns.`);
  element('left-out').textContent = sentences.join(' ');
}

const drawBar = (label, width, text, className = '') =>
  `<span>${escapeHtml(label)}</span><span><i class="${className}" style="width:${Math.max(1, width)}%"></i></span><span>${text}</span>`;

function drawBars(groups) {
  const largest = Math.max(1, ...groups.map(({ sum }) => Math.abs(sum)));
  const bars = groups.map(({ label, sum }) =>
    drawBar(label, (Math.abs(sum) / largest) * 100, formatMoney(sum), sum < 0 ? 'is-negative' : ''),
  );
  return `<div class="bars">${bars.join('')}</div>`;
}

function drawTotals({ totals }) {
  const drawCurrency = ({ currency, sum, count, months, names }) => `
    <div>
      <h2>${escapeHtml(formatMoney(sum, currency))}</h2>
      <p class="soft bars-title">${currency ? '' : 'No currency given. '}Total of ${formatCount(count, 'record')}, by month</p>
      ${drawBars(months.slice(-MONTHS_TO_SHOW))}
      ${months.length > MONTHS_TO_SHOW ? '<p class="soft">The last 12 are shown. The report has all.</p>' : ''}
    </div>
    <div>
      <h2>By customer or supplier</h2>
      <p class="soft bars-title">Largest first${currency ? `, in ${escapeHtml(currency)}` : ''}</p>
      ${drawBars(names.slice(0, NAMES_TO_SHOW))}
      ${names.length > NAMES_TO_SHOW ? `<p class="soft">And ${names.length - NAMES_TO_SHOW} more in the report.</p>` : ''}
    </div>`;
  const placeholder =
    '<div><h2>Totals</h2><p class="soft">Totals show here once a file has amounts.</p></div>';
  element('totals').innerHTML = totals.map(drawCurrency).join('') || placeholder;
}

export function drawTimeSaved({ sheets }, { rowsRead, records }) {
  const setting = (id) => Math.max(0, Number.parseFloat(element(id).value) || 0);
  const { byHand, checking, saved } = estimateTimeSaved(
    { files: countFiles(sheets), rows: rowsRead, rowsToCheck: countMarked(records) },
    {
      minutesPerFile: setting('minutes-per-file'),
      secondsPerRow: setting('seconds-per-row'),
      minutesPerCheck: setting('minutes-per-check'),
    },
  );
  element('time-saved').textContent = formatMinutes(saved);

  const perMonth = saved * setting('times-per-month');
  const hourlyCost = setting('hourly-cost');
  let text = 'Add a file to see an estimate.';
  if (sheets.length) {
    text = `About ${formatMinutes(saved)} each time, or ${formatMinutes(perMonth)} a month.`;
    if (hourlyCost) {
      const money = Math.round((perMonth / 60) * hourlyCost).toLocaleString();
      text += ` At your hourly cost that is about ${money} a month.`;
    }
  }
  element('time-text').textContent = text;

  const longest = Math.max(1, byHand, checking);
  element('time-bars').innerHTML =
    drawBar('By hand', (byHand / longest) * 100, formatMinutes(byHand)) +
    drawBar('With this tool', (checking / longest) * 100, formatMinutes(checking));
}
