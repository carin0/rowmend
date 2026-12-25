// Reads dates in many styles and turns them all into "2026-01-31".

import { cellContent, trimSpaces } from './text.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY_IN_MS = 24 * 60 * 60 * 1000;
const EXCEL_DAYS_BEFORE_1970 = 25569;

// Some exports add a time after the date. We accept it and ignore it.
const TIME = String.raw`(?:[T ,]+\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?\s*(?:[ap]m)?\s*(?:Z|[+-]\d{2}:?\d{2})?)?$`;

const YEAR_FIRST = new RegExp(String.raw`^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})` + TIME, 'i'); // 2026-01-31
const ALL_NUMBERS = new RegExp(
  String.raw`^(\d{1,2})\s?[-/.]\s?(\d{1,2})\s?[-/.]\s?(\d{4}|\d{2})` + TIME, // 31/01/2026
  'i',
);
const DAY_THEN_MONTH = // 31 Jan 2026
  /^(?:[a-z]{3,9}\.?,? )?(\d{1,2})(?:st|nd|rd|th)?[-/ .,]+([a-z]{3,9})[-/ .,']+(\d{4}|\d{2})$/i;
const MONTH_THEN_DAY = // January 31, 2026
  /^(?:[a-z]{3,9}\.?,? )?([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4}|\d{2})$/i;
const NO_SEPARATORS = /^((?:19|20)\d\d)(\d\d)(\d\d)$/; // 20260131

/** Builds "2026-01-31", or returns null for a day that does not exist, such as 30 February. */
function buildDate(yearText, monthText, dayText) {
  let year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  if (year < 100) year += year < 70 ? 2000 : 1900;
  const date = new Date(Date.UTC(year, month - 1, day));
  const exists = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return year > 1899 && year < 2200 && exists ? date.toISOString().slice(0, 10) : null;
}

const monthNumber = (name) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
const certain = (date) => (date ? { value: date, unsure: false } : null);

/**
 * Reads one date. `order` is 'dayFirst' or 'monthFirst' and settles dates like 03/04/2026.
 * Returns { value, unsure }, or null when it is not a date.
 */
export function readDate(input, order) {
  if (typeof input === 'number') {
    // Excel stores dates as a count of days.
    if (input <= 20000 || input >= 80000) return null;
    const date = new Date(Math.round((Math.floor(input) - EXCEL_DAYS_BEFORE_1970) * DAY_IN_MS));
    return certain(date.toISOString().slice(0, 10));
  }

  const text = trimSpaces(input);
  let match = text.match(YEAR_FIRST);
  if (match) return certain(buildDate(match[1], match[2], match[3]));

  match = text.match(ALL_NUMBERS);
  if (match) {
    const [, first, second, year] = match;
    const dayFirst = buildDate(year, second, first);
    const monthFirst = buildDate(year, first, second);
    if (dayFirst && monthFirst && Number(first) !== Number(second)) {
      return { value: order === 'monthFirst' ? monthFirst : dayFirst, unsure: true };
    }
    return certain(dayFirst || monthFirst);
  }

  match = text.match(DAY_THEN_MONTH);
  if (match && monthNumber(match[2])) {
    return certain(buildDate(match[3], monthNumber(match[2]), match[1]));
  }
  match = text.match(MONTH_THEN_DAY);
  if (match && monthNumber(match[1])) {
    return certain(buildDate(match[3], monthNumber(match[1]), match[2]));
  }
  match = text.match(NO_SEPARATORS);
  return match ? certain(buildDate(match[1], match[2], match[3])) : null;
}

/**
 * Works out whether a file writes the day or the month first.
 * One date like 31/01/2026 settles it, because there is no month 31.
 */
export function findDateOrder(cells, orderIfUnclear) {
  let dayFirst = 0;
  let monthFirst = 0;
  let unclear = 0;
  for (const cell of cells) {
    const match = trimSpaces(cellContent(cell)).match(ALL_NUMBERS);
    if (!match) continue;
    const first = Number(match[1]);
    const second = Number(match[2]);
    if (first > 12 && second <= 12) dayFirst++;
    else if (second > 12 && first <= 12) monthFirst++;
    else if (first !== second) unclear++;
  }
  let order = orderIfUnclear;
  if (dayFirst > monthFirst) order = 'dayFirst';
  if (monthFirst > dayFirst) order = 'monthFirst';
  return {
    order,
    // The file uses both orders, so each unclear date is marked.
    isMixed: dayFirst > 0 && monthFirst > 0,
    // Nothing in the file settles it, so the whole file gets one note.
    isGuess: unclear > 0 && dayFirst === 0 && monthFirst === 0,
  };
}
