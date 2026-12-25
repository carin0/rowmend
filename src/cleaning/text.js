// Small helpers for text and currencies.

const CURRENCY_SYMBOLS = { '€': 'EUR', '£': 'GBP', $: 'USD', '¥': 'JPY', '₹': 'INR' };
const CURRENCY_CODES = [
  'EUR',
  'GBP',
  'USD',
  'CAD',
  'AUD',
  'NZD',
  'CHF',
  'SEK',
  'NOK',
  'DKK',
  'PLN',
  'INR',
  'JPY',
  'ZAR',
  'SGD',
  'HKD',
  'AED',
  'BRL',
  'MXN',
  'PHP',
  'CZK',
  'HUF',
  'RON',
  'TRY',
];
const ANY_CODE = CURRENCY_CODES.join('|');
const CODE_IN_TEXT = new RegExp(`(?<![a-z])(${ANY_CODE})(?![a-z])`, 'i');
const ALL_CODES_IN_TEXT = new RegExp(CODE_IN_TEXT.source, 'gi');
// "try" is also an English word, so in a heading it only counts inside brackets.
const CODE_IN_HEADING = new RegExp(`\\((${ANY_CODE})\\)|\\b(${ANY_CODE.replace('|TRY', '')})\\b`, 'gi');

const removeAccents = (text) =>
  String(text ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');

/** Removes invisible characters, double spaces, and spaces at the ends. */
export const trimSpaces = (value) =>
  String(value ?? '')
    .replace(/[\u200b\u200e\u200f\ufeff]/g, '')
    .replace(/[\s\u00a0]+/g, ' ')
    .trim();

/** A simple form for comparing two texts: "Café  LTD." and "cafe ltd" both become "cafe ltd". */
export const simplify = (text) =>
  removeAccents(text)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Like simplify(), but for headings: "Invoice #" becomes "invoice no", "Total (EUR)" becomes "total". */
export function simplifyHeading(heading) {
  return removeAccents(heading)
    .toLowerCase()
    .replace(/%/g, ' percent ')
    .replace(/#/g, ' no ')
    .replace(/[€£$¥₹]/g, ' ')
    .replace(CODE_IN_HEADING, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\b(number|num|nr|nbr)\b/g, 'no')
    .replace(/\binclud(ing|es)\b/g, 'incl')
    .replace(/\bexclud(ing|es)\b/g, 'excl')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/( no)+$/, ' no');
}

/** Finds a currency in a text like "€5", "5 EUR" or "Total (EUR)". Returns '' if there is none. */
export function findCurrency(value) {
  const text = String(value ?? '');
  const code = text.match(CODE_IN_TEXT);
  if (code) return code[1].toUpperCase();
  const symbol = Object.keys(CURRENCY_SYMBOLS).find((sign) => text.includes(sign));
  return symbol ? CURRENCY_SYMBOLS[symbol] : '';
}

export const removeCurrency = (text) => text.replace(ALL_CODES_IN_TEXT, '').replace(/[€£$¥₹]/g, '');

/** Column letters as Excel shows them: 0 is A, 25 is Z, 26 is AA. */
export function columnLetter(index) {
  let letters = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  }
  return letters;
}

// A cell is usually plain text or a number. An Excel cell formatted as money
// is kept as { number, currency }, so that the currency is not lost.
export const cellContent = (cell) => (cell && typeof cell === 'object' ? cell.number : cell);
export const cellCurrency = (cell) => (cell && typeof cell === 'object' ? cell.currency : '');
export const isFilled = (cell) => trimSpaces(cellContent(cell)) !== '';
