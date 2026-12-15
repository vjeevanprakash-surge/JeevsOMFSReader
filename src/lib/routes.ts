/**
 * Article URLs: `/article/pmid:123` or `/article/doi:10.1016/j.x.2026.1`.
 * The route is a splat (`/article/*`), so DOI slashes are fine whether or not the browser decodes the
 * hash (some, e.g. iPhone browsers, have; an encoded `%2F` that gets decoded used to break the route).
 * Only characters that would end the path (`?`, `#`, `%`, spaces…) are encoded.
 */
const encodeId = (id: string) => encodeURIComponent(id).replace(/%2F/gi, '/').replace(/%3A/gi, ':');
export const articlePath = (id: string) => `/article/${encodeId(id)}`;
/** The in-app reader for an article's full text: `/read/pmid:123`. */
export const readerPath = (id: string) => `/read/${encodeId(id)}`;
/** The journal-club appraisal sheet: `/club/pmid:123`. */
export const clubPath = (id: string) => `/club/${encodeId(id)}`;

/** Recovers the article id from the splat, tolerating already-decoded or malformed input. */
export function parseArticleId(raw: string | undefined): string {
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw; // a literal % in an already-decoded DOI
  }
}

/** Browse filters (lib/filters.ts) other than the specialty, which Shorts shares. */
const BROWSE_ONLY = ['region', 'journal', 'topic', 'type', 'from', 'to', 'all'];

/**
 * Shorts is the home page; Browse lives at /browse. Links made before (`#/?journal=jcd`) carry
 * Browse filters: those go to Browse. Returns where to go, or undefined to show Shorts.
 */
export function homeRedirect(search: string): string | undefined {
  const p = new URLSearchParams(search);
  return BROWSE_ONLY.some((k) => p.has(k)) ? `/browse${search}` : undefined;
}
