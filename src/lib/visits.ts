import type { Article } from './types';

/**
 * Visits, for "new since your last visit". A visit ends after 30 minutes away; the start of the
 * previous visit is what "last visit" means. Kept on this device only.
 */
const LAST = 'omfs-last-visit';
const THIS = 'omfs-this-visit';
const GAP_MS = 30 * 60_000;

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    // Private mode: every visit looks like the first.
  }
}

/** Call at start-up and whenever the app comes back to the foreground. */
export function touchVisit(now = Date.now()) {
  let cur: { start: number; seen: number } | undefined;
  try {
    const v = JSON.parse(read(THIS) ?? 'null');
    if (typeof v?.start === 'number' && typeof v?.seen === 'number') cur = v;
  } catch {
    // Corrupt: start afresh.
  }
  if (cur && now - cur.seen <= GAP_MS) {
    write(THIS, JSON.stringify({ ...cur, seen: now }));
    return;
  }
  if (cur) write(LAST, String(cur.start));
  write(THIS, JSON.stringify({ start: now, seen: now }));
}

/** When the previous visit started, if there was one. */
export function lastVisit(): number | undefined {
  return Number(read(LAST)) || undefined;
}

const localDay = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Added to PubMed/Crossref after the last visit: a later day, or the same day but first seen on
 * this device since then. False when there has been no earlier visit.
 */
export function sinceLastVisit(a: Article, last = lastVisit()): boolean {
  if (!last) return false;
  const added = (a.addedDate || a.pubDate).slice(0, 10);
  const day = localDay(last);
  return added > day || (added === day && (a.firstSeen ?? 0) > last);
}

export const lastVisitLabel = (last = lastVisit()) =>
  last ? new Date(last).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : '';
