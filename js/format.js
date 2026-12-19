// SHELL FILE: shared with app-template. Improve it in the template, then pull it into apps.
// Display formatting and text cleanup only. No DOM, no state.

// Collapse runs of whitespace and trim: "  Red   Bull " -> "Red Bull". The Worker does the same.
export const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// Matching key: same as norm, lower-cased. Use it for duplicate checks, never for display.
export const keyOf = (s) => norm(s).toLowerCase();

// Today as YYYY-MM-DD in the phone's own time zone.
export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
