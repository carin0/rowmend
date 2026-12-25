// Adds up the clean records, and estimates the time saved.

import { roundToCents } from './numbers.js';

function addTo(map, key, amount) {
  const group = map.get(key) ?? { label: key, sum: 0, count: 0 };
  group.sum = roundToCents(group.sum + amount);
  group.count++;
  map.set(key, group);
}

/**
 * Totals by month and by name. Every currency gets its own totals, because
 * euros and pounds can't simply be added together. The most used one comes first.
 */
export function addUp(records) {
  const currencies = new Map();
  for (const { values } of records) {
    if (typeof values.total !== 'number') continue;
    const currency = values.currency ?? '';
    if (!currencies.has(currency)) {
      currencies.set(currency, { currency, sum: 0, count: 0, months: new Map(), names: new Map() });
    }
    const group = currencies.get(currency);
    const month = /^\d{4}-/.test(values.date) ? values.date.slice(0, 7) : 'No date';
    group.sum = roundToCents(group.sum + values.total);
    group.count++;
    addTo(group.months, month, values.total);
    addTo(group.names, values.name ?? 'No name', values.total);
  }

  return [...currencies.values()]
    .sort((a, b) => b.count - a.count)
    .map((group) => ({
      ...group,
      months: [...group.months.values()].sort((a, b) => (a.label < b.label ? -1 : 1)),
      names: [...group.names.values()].sort((a, b) => b.sum - a.sum),
    }));
}

/**
 * An estimate in minutes, not a measurement: the time to do it all by hand,
 * minus the time to check the rows that were marked.
 */
export function estimateTimeSaved(
  { files, rows, rowsToCheck },
  { minutesPerFile, secondsPerRow, minutesPerCheck },
) {
  const byHand = files * minutesPerFile + (rows * secondsPerRow) / 60;
  const checking = rowsToCheck * minutesPerCheck;
  return { byHand, checking, saved: Math.max(0, byHand - checking) };
}
