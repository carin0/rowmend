// Turns values into the text people see on the page.

/** Cell text comes from other people's files, so it must never be treated as HTML. */
export const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character],
  );

export function formatMoney(amount, currency) {
  const number = amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? `${number} ${currency}` : number;
}

/** formatCount(1, 'copy', 'copies') gives "1 copy", and with 2 it gives "2 copies". */
export const formatCount = (count, one, many = `${one}s`) =>
  `${count.toLocaleString()} ${count === 1 ? one : many}`;

export function formatMinutes(minutes) {
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  return total % 60 ? `${hours} h ${total % 60} min` : `${hours} h`;
}

/** Today in the person's own time zone, as 2026-01-31. */
export function todayAsText() {
  const today = new Date();
  const twoDigits = (number) => String(number).padStart(2, '0');
  return [today.getFullYear(), twoDigits(today.getMonth() + 1), twoDigits(today.getDate())].join('-');
}
