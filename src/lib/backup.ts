import { exportStores, importStores, type BackupStore } from './db';
import { downloadText } from './citation';
import { refreshNoteIds } from './notes';
import { refreshReadIds } from './reads';

/**
 * Backup and restore: everything the reader has made on this device (saved papers, reads, notes,
 * lists, My topics...) as one JSON file, to move to a new phone or keep safe. Not included: PDFs and
 * full text (fetched again), and Settings (the NCBI key and contact email stay on this device).
 */
const APP = 'jeevs-omfs-reader';
const SCHEMA = 1;
/** localStorage keys carried in a backup. */
const KEYS = ['omfs-my-topics', 'omfs-sound', 'omfs-recent-searches', 'omfs-shorts-hints', 'omfs-last-visit'];
const LAST_BACKUP = 'omfs-last-backup';

export interface Backup {
  app: typeof APP;
  schema: typeof SCHEMA;
  exportedAt: string;
  stores: Partial<Record<BackupStore, unknown[]>>;
  localStorage: Record<string, string>;
}

export async function makeBackup(): Promise<Backup> {
  const local: Record<string, string> = {};
  for (const k of KEYS) {
    try {
      const v = localStorage.getItem(k);
      if (v !== null) local[k] = v;
    } catch {
      // Private mode.
    }
  }
  return { app: APP, schema: SCHEMA, exportedAt: new Date().toISOString(), stores: await exportStores(), localStorage: local };
}

export async function downloadBackup() {
  const b = await makeBackup();
  downloadText(`jeevs-omfs-backup-${b.exportedAt.slice(0, 10)}.json`, JSON.stringify(b));
  try {
    localStorage.setItem(LAST_BACKUP, String(Date.now()));
  } catch {
    // Private mode.
  }
}

export function lastBackup(): number | undefined {
  try {
    return Number(localStorage.getItem(LAST_BACKUP)) || undefined;
  } catch {
    return undefined;
  }
}

// ---- Checking a file before anything in it is used -------------------------------------------

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 20_000): v is string => typeof v === 'string' && v.length <= max;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const id = (v: unknown): v is string => str(v, 200) && v.length > 0;
const strs = (v: unknown, max = 2000) => Array.isArray(v) && v.length <= max && v.every((x) => str(x, 500));
const optStr = (v: unknown, max?: number) => v === undefined || str(v, max);
/** Only web links: a file must not be able to plant a javascript: link. */
const optUrl = (v: unknown) => v === undefined || (str(v, 2000) && /^https?:\/\//i.test(v));
const ANSWERS = new Set(['yes', 'no', 'unclear']);

const CHECK: Record<BackupStore, (r: Obj) => boolean> = {
  bookmarks: (r) => id(r.id) && num(r.savedAt),
  reads: (r) => id(r.id) && num(r.at),
  skips: (r) => id(r.id) && num(r.at),
  notes: (r) =>
    id(r.id) &&
    str(r.text) &&
    num(r.updatedAt) &&
    optStr(r.bottomLine) &&
    (r.pico === undefined || (isObj(r.pico) && ['population', 'intervention', 'comparison', 'outcome'].every((k) => str((r.pico as Obj)[k], 5000)))) &&
    (r.appraisal === undefined ||
      (isObj(r.appraisal) && Object.entries(r.appraisal).every(([k, v]) => str(k, 100) && typeof v === 'string' && ANSWERS.has(v)))),
  lists: (r) => id(r.id) && str(r.name, 200) && num(r.createdAt) && num(r.updatedAt) && strs(r.articleIds, 5000) && (r.articleIds as string[]).every(id),
  articles: (r) =>
    id(r.id) &&
    str(r.title, 5000) &&
    str(r.abstract, 100_000) &&
    Array.isArray(r.authors) &&
    r.authors.length <= 2000 &&
    r.authors.every((a) => isObj(a) && str(a.last, 300) && str(a.first, 300) && str(a.initials, 50)) &&
    ['journalId', 'journalTitle', 'journalAbbr', 'pubDate', 'addedDate'].every((k) => str(r[k], 500)) &&
    ['pmid', 'pmcid', 'doi', 'volume', 'issue', 'pages', 'studyType'].every((k) => optStr(r[k], 500)) &&
    num(r.year) &&
    strs(r.keywords) &&
    strs(r.topics) &&
    typeof r.isOpenAccess === 'boolean' &&
    optUrl(r.pdfUrl) &&
    (r.firstSeen === undefined || num(r.firstSeen)),
};

/** Fields each record keeps; anything else in the file is dropped. */
const FIELDS: Record<BackupStore, string[]> = {
  bookmarks: ['id', 'savedAt'],
  reads: ['id', 'at'],
  skips: ['id', 'at'],
  notes: ['id', 'text', 'updatedAt', 'pico', 'appraisal', 'bottomLine'],
  lists: ['id', 'name', 'articleIds', 'createdAt', 'updatedAt'],
  articles: [
    'id', 'pmid', 'pmcid', 'doi', 'title', 'abstract', 'authors', 'journalId', 'journalTitle', 'journalAbbr', 'volume',
    'issue', 'pages', 'pubDate', 'addedDate', 'year', 'keywords', 'topics', 'studyType', 'isOpenAccess', 'pdfUrl', 'firstSeen',
  ],
};
const pick = (r: Obj, keys: string[]) => Object.fromEntries(keys.filter((k) => r[k] !== undefined).map((k) => [k, r[k]]));

export class BackupError extends Error {}

/** Checks a parsed file and keeps only what it should hold. Throws BackupError if it isn't a backup. */
export function checkBackup(raw: unknown): Backup {
  if (!isObj(raw) || raw.app !== APP) throw new BackupError('This file isn’t a Jeevs OMFS Reader backup.');
  if (raw.schema !== SCHEMA) throw new BackupError('This backup is from a different version of the app.');
  const stores: Backup['stores'] = {};
  if (isObj(raw.stores)) {
    for (const s of Object.keys(CHECK) as BackupStore[]) {
      const rows = raw.stores[s];
      if (Array.isArray(rows)) stores[s] = rows.filter((r): r is Obj => isObj(r) && CHECK[s](r)).map((r) => pick(r, FIELDS[s]));
    }
  }
  const local: Record<string, string> = {};
  if (isObj(raw.localStorage)) for (const k of KEYS) if (str(raw.localStorage[k], 10_000)) local[k] = raw.localStorage[k] as string;
  return { app: APP, schema: SCHEMA, exportedAt: str(raw.exportedAt, 40) ? raw.exportedAt : '', stores, localStorage: local };
}

export interface RestoreSummary {
  saved: number;
  reads: number;
  notes: number;
  lists: number;
}

/** Merges a backup into this device: newer records win, nothing is deleted. */
export async function restoreBackup(raw: unknown): Promise<RestoreSummary> {
  const b = checkBackup(raw);
  const counts = await importStores(b.stores as Partial<Record<BackupStore, { id: string }[]>>);
  for (const [k, v] of Object.entries(b.localStorage)) {
    try {
      // Settings already chosen on this device are kept.
      if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
    } catch {
      // Private mode.
    }
  }
  await Promise.all([refreshReadIds(), refreshNoteIds()]);
  return { saved: counts.bookmarks ?? 0, reads: counts.reads ?? 0, notes: counts.notes ?? 0, lists: counts.lists ?? 0 };
}

export async function restoreFromFile(file: File): Promise<RestoreSummary> {
  if (file.size > 50 * 1024 * 1024) throw new BackupError('That file is too large to be a backup.');
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new BackupError('This file isn’t a Jeevs OMFS Reader backup.');
  }
  return restoreBackup(raw);
}
