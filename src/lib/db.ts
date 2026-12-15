import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { FullText } from './fulltext';
import type { Article } from './types';

interface OmfsDB extends DBSchema {
  articles: { key: string; value: Article };
  bookmarks: { key: string; value: { id: string; savedAt: number } };
  pdfs: { key: string; value: { id: string; blob: Blob; savedAt: number } };
  /** Last result of each query, so repeat visits (and offline use) show results instantly. */
  queries: { key: string; value: { key: string; ids: string[]; total: number; hasMore: boolean; at: number } };
  /** Full text opened in the reader, kept for offline reading. */
  fulltext: { key: string; value: { id: string; doc: FullText; savedAt: number } };
  /** Papers read on this device (article page, reader, Shorts), for the streak and "Read" tags. */
  reads: { key: string; value: { id: string; at: number } };
  /** Papers skipped in Shorts, so they don't come back. */
  skips: { key: string; value: { id: string; at: number } };
  /** The reader's own note on a paper, and their journal-club appraisal of it. */
  notes: { key: string; value: Note };
  /** Reading lists ("Journal club", "Thesis"...). */
  lists: { key: string; value: ReadingList };
}

export interface Pico {
  population: string;
  intervention: string;
  comparison: string;
  outcome: string;
}
export type Answer = 'yes' | 'no' | 'unclear';
export interface Note {
  /** The article id. */
  id: string;
  text: string;
  updatedAt: number;
  pico?: Pico;
  /** Checklist item id → answer. */
  appraisal?: Record<string, Answer>;
  bottomLine?: string;
}
export interface ReadingList {
  id: string;
  name: string;
  articleIds: string[];
  createdAt: number;
  updatedAt: number;
}

let dbp: Promise<IDBPDatabase<OmfsDB>> | undefined;
const db = () =>
  (dbp ??= openDB<OmfsDB>('omfs-reader', 5, {
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        d.createObjectStore('articles', { keyPath: 'id' });
        d.createObjectStore('bookmarks', { keyPath: 'id' });
        d.createObjectStore('pdfs', { keyPath: 'id' });
      }
      if (oldVersion < 2) d.createObjectStore('queries', { keyPath: 'key' });
      if (oldVersion < 3) d.createObjectStore('fulltext', { keyPath: 'id' });
      if (oldVersion < 4) {
        d.createObjectStore('reads', { keyPath: 'id' });
        d.createObjectStore('skips', { keyPath: 'id' });
      }
      if (oldVersion < 5) {
        d.createObjectStore('notes', { keyPath: 'id' });
        d.createObjectStore('lists', { keyPath: 'id' });
      }
    },
  }));

/** Caches articles, keeping each one's original `firstSeen` time. Returns them with `firstSeen` set. */
export async function cacheArticles(articles: Article[]): Promise<Article[]> {
  const tx = (await db()).transaction('articles', 'readwrite');
  const now = Date.now();
  const out = await Promise.all(
    articles.map(async (a) => {
      const prev = await tx.store.get(a.id);
      const merged = { ...a, firstSeen: prev?.firstSeen ?? now };
      await tx.store.put(merged);
      return merged;
    }),
  );
  await tx.done;
  return out;
}

export const getArticle = async (id: string) => (await db()).get('articles', id);
export const allArticles = async () => (await db()).getAll('articles');

export const isBookmarked = async (id: string) => !!(await (await db()).get('bookmarks', id));
export const addBookmark = async (id: string) => (await db()).put('bookmarks', { id, savedAt: Date.now() });
export const allBookmarks = async () => (await db()).getAll('bookmarks');
export const removeBookmark = async (id: string) => (await db()).delete('bookmarks', id);

export async function bookmarkedArticles(): Promise<Article[]> {
  const d = await db();
  const marks = (await d.getAll('bookmarks')).sort((a, b) => b.savedAt - a.savedAt);
  const arts = await Promise.all(marks.map((m) => d.get('articles', m.id)));
  return arts.filter(Boolean) as Article[];
}

export const getPdf = async (id: string) => (await db()).get('pdfs', id);
export const savePdf = async (id: string, blob: Blob) => (await db()).put('pdfs', { id, blob, savedAt: Date.now() });
export const deletePdf = async (id: string) => (await db()).delete('pdfs', id);
export const pdfIds = async () => (await db()).getAllKeys('pdfs');

export const getFullTextDoc = async (id: string) => (await db()).get('fulltext', id);
export const saveFullTextDoc = async (id: string, doc: FullText) => (await db()).put('fulltext', { id, doc, savedAt: Date.now() });
export const fullTextIds = async () => (await db()).getAllKeys('fulltext');

export async function saveQueryResult(key: string, ids: string[], total: number, hasMore: boolean) {
  await (await db()).put('queries', { key, ids, total, hasMore, at: Date.now() });
}

export async function cachedQueryResult(key: string) {
  const d = await db();
  const q = await d.get('queries', key);
  if (!q) return undefined;
  const articles = (await Promise.all(q.ids.map((id) => d.get('articles', id)))).filter(Boolean) as Article[];
  return { articles, total: q.total, hasMore: q.hasMore };
}

/** Records a read; the first read of a paper keeps its time (the streak counts days, not repeats). */
export async function saveRead(id: string, at = Date.now()) {
  const d = await db();
  if (!(await d.get('reads', id))) await d.put('reads', { id, at });
}
export const allReads = async () => (await db()).getAll('reads');

const SKIP_DAYS = 30;
export const addSkip = async (id: string) => (await db()).put('skips', { id, at: Date.now() });
/** Papers skipped in the last 30 days (older skips are dropped). */
export async function skipIds(): Promise<Set<string>> {
  const d = await db();
  const cutoff = Date.now() - SKIP_DAYS * 864e5;
  const all = await d.getAll('skips');
  for (const s of all) if (s.at < cutoff) await d.delete('skips', s.id);
  return new Set(all.filter((s) => s.at >= cutoff).map((s) => s.id));
}

export const getNote = async (id: string) => (await db()).get('notes', id);
export const allNotes = async () => (await db()).getAll('notes');
/** Saves a note; one with nothing in it at all is deleted. */
export async function saveNote(n: Note) {
  const d = await db();
  const empty =
    !n.text.trim() &&
    !n.bottomLine?.trim() &&
    !Object.keys(n.appraisal ?? {}).length &&
    !Object.values(n.pico ?? {}).some((v) => v.trim());
  if (empty) await d.delete('notes', n.id);
  else await d.put('notes', { ...n, updatedAt: Date.now() });
}

export const allLists = async () => (await db()).getAll('lists').then((l) => l.sort((a, b) => a.createdAt - b.createdAt));
export async function saveList(l: ReadingList) {
  await (await db()).put('lists', { ...l, updatedAt: Date.now() });
}
export const deleteList = async (id: string) => (await db()).delete('lists', id);
export async function newList(name: string): Promise<ReadingList> {
  const now = Date.now();
  const l = { id: `l${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, articleIds: [], createdAt: now, updatedAt: now };
  await (await db()).put('lists', l);
  return l;
}
/** Adds the paper to the list (and to Saved), or takes it out. */
export async function toggleInList(listId: string, articleId: string, on: boolean) {
  const d = await db();
  const l = await d.get('lists', listId);
  if (!l) return;
  const ids = l.articleIds.filter((x) => x !== articleId);
  if (on) {
    ids.unshift(articleId);
    if (!(await d.get('bookmarks', articleId))) await d.put('bookmarks', { id: articleId, savedAt: Date.now() });
  }
  await d.put('lists', { ...l, articleIds: ids, updatedAt: Date.now() });
}

/** The stores a backup carries (not PDFs, full text or query caches: those can be fetched again). */
export const BACKUP_STORES = ['bookmarks', 'reads', 'skips', 'notes', 'lists', 'articles'] as const;
export type BackupStore = (typeof BACKUP_STORES)[number];

export async function exportStores(): Promise<Record<BackupStore, unknown[]>> {
  const d = await db();
  const [bookmarks, reads, skips, notes, lists] = await Promise.all([
    d.getAll('bookmarks'),
    d.getAll('reads'),
    d.getAll('skips'),
    d.getAll('notes'),
    d.getAll('lists'),
  ]);
  // Only the papers something refers to, so a restored Saved page and lists show them offline.
  const wanted = new Set([...bookmarks.map((b) => b.id), ...notes.map((n) => n.id), ...lists.flatMap((l) => l.articleIds)]);
  const articles = (await Promise.all([...wanted].map((id) => d.get('articles', id)))).filter(Boolean);
  return { bookmarks, reads, skips, notes, lists, articles };
}

const stamp = (r: unknown) => {
  const o = r as { at?: number; savedAt?: number; updatedAt?: number; firstSeen?: number };
  return o.updatedAt ?? o.savedAt ?? o.at ?? o.firstSeen ?? 0;
};
/** Merges checked records in: a record replaces what is here only if it is newer. Returns counts. */
export async function importStores(data: Partial<Record<BackupStore, { id: string }[]>>) {
  const d = await db();
  const counts: Partial<Record<BackupStore, number>> = {};
  for (const store of BACKUP_STORES) {
    const rows = data[store];
    if (!rows?.length) continue;
    const tx = d.transaction(store, 'readwrite');
    let n = 0;
    for (const row of rows) {
      const prev = await tx.store.get(row.id);
      // Reads keep their first time (see saveRead); everything else keeps the newest.
      const take = !prev || (store === 'reads' ? stamp(row) < stamp(prev) : stamp(row) > stamp(prev));
      if (take) {
        await tx.store.put(row as never);
        n++;
      }
    }
    await tx.done;
    counts[store] = n;
  }
  return counts;
}
