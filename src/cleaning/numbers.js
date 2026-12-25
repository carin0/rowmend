// Reads amounts such as "€1.234,56", "$1,234.56" and "(45.00)" as plain numbers.

import { removeCurrency, trimSpaces } from './text.js';

/** Adds up money without tiny rounding errors such as 0.1 + 0.2 = 0.30000000000000004. */
export const roundToCents = (number) => Math.round((number + Number.EPSILON) * 100) / 100;

const keepNumberParts = (text) =>
  removeCurrency(trimSpaces(text))
    .replace(/[\s'’]/g, '')
    .replace(/[−–]/g, '-');

/**
 * Finds out how a file writes decimals: 'comma' (1.234,56), 'dot' (1,234.56) or '' (can't tell).
 */
export function findDecimalMark(values) {
  let comma = 0;
  let dot = 0;
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const text = keepNumberParts(value).replace(/[()-]/g, '');
    if (/^\d[\d.]*,\d{1,2}$/.test(text) || /\.\d{3},/.test(text)) comma++;
    else if (/^\d[\d,]*\.\d{1,2}$/.test(text) || /,\d{3}\./.test(text)) dot++;
  }
  if (comma > dot) return 'comma';
  return dot > comma ? 'dot' : '';
}

/** Turns "1.234,56" or "1,234.56" into "1234.56". Returns null if it makes no sense. */
function normalizeMarks(text, decimalMark) {
  const commas = text.split(',').length - 1;
  const dots = text.split('.').length - 1;

  if (commas && dots) {
    if (commas > 1 && dots > 1) return null;
    // The mark that comes last is the decimal one.
    const commaIsDecimal = text.lastIndexOf(',') > text.lastIndexOf('.');
    const plain = commaIsDecimal ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
    return { plain, unsure: false };
  }
  // A mark used more than once separates thousands: 1,234,567.
  if (commas > 1) return { plain: text.replace(/,/g, ''), unsure: false };
  if (dots > 1) return { plain: text.replace(/\./g, ''), unsure: false };

  // One mark and three digits, such as 1.234, can be read two ways. The rest of the file decides.
  if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(text)) {
    const isThousands = commas ? decimalMark !== 'comma' : decimalMark === 'comma';
    return { plain: text.replace(/[.,]/, isThousands ? '' : '.'), unsure: !decimalMark };
  }
  return { plain: text.replace(',', '.'), unsure: false };
}

/** Reads one amount. Returns { value, unsure }, or null when it is not a number. */
export function readNumber(input, decimalMark) {
  if (typeof input === 'number') return Number.isFinite(input) ? { value: input, unsure: false } : null;

  let text = keepNumberParts(input);
  let isNegative = false;
  if (/^\(.*\)$/.test(text)) {
    // Bookkeepers write negative amounts in brackets.
    isNegative = true;
    text = text.slice(1, -1);
  }
  if (/^-|-$/.test(text)) {
    isNegative = !isNegative;
    text = text.replace(/^-|-$/, '');
  }
  text = text.replace(/^\+/, '');
  if (!/^[\d.,]*\d[\d.,]*$/.test(text)) return null;

  const result = normalizeMarks(text, decimalMark);
  const number = result ? Number(result.plain) : NaN;
  if (!Number.isFinite(number)) return null;
  return { value: isNegative ? -number : number, unsure: result.unsure };
}
