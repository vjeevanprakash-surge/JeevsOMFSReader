import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BackupError, checkBackup, makeBackup, restoreBackup } from './backup';
import { addBookmark, allNotes, cacheArticles, saveNote, saveRead, allReads } from './db';
import type { Article } from './types';

const art: Article = {
  id: 'pmid:1', title: 'T', abstract: 'A', authors: [{ last: 'L', first: 'F', initials: 'F' }], journalId: 'joms',
  journalTitle: 'J', journalAbbr: 'J', pubDate: '2026-01-01', addedDate: '2026-01-01', year: 2026, keywords: [], topics: [],
  isOpenAccess: true,
};

describe('backup', () => {
  it('round-trips saved papers, reads and notes', async () => {
    await cacheArticles([art]);
    await addBookmark(art.id);
    await saveRead(art.id, 1000);
    await saveNote({ id: art.id, text: 'good paper', updatedAt: 0 });
    const b = JSON.parse(JSON.stringify(await makeBackup()));
    expect(b.stores.articles).toHaveLength(1);
    expect(b.stores.bookmarks).toHaveLength(1);
    expect(b.localStorage['omfs-settings']).toBeUndefined();
    const r = await restoreBackup(b);
    // Same data already here: nothing newer to take.
    expect(r).toEqual({ saved: 0, reads: 0, notes: 0, lists: 0 });
  });

  it('merges: newer notes win, the earliest read time is kept', async () => {
    const newer = { id: art.id, text: 'updated', updatedAt: Date.now() + 60_000 };
    const r = await restoreBackup({ app: 'jeevs-omfs-reader', schema: 1, stores: { notes: [newer], reads: [{ id: art.id, at: 5000 }] } });
    expect(r.notes).toBe(1);
    expect((await allNotes())[0].text).toBe('updated');
    expect((await allReads())[0].at).toBe(1000);
  });

  it('rejects other files', () => {
    expect(() => checkBackup({ app: 'other', schema: 1 })).toThrow(BackupError);
    expect(() => checkBackup({ app: 'jeevs-omfs-reader', schema: 2 })).toThrow(BackupError);
    expect(() => checkBackup([1, 2])).toThrow(BackupError);
  });

  it('drops bad records, unknown fields and unknown keys', () => {
    const b = checkBackup({
      app: 'jeevs-omfs-reader',
      schema: 1,
      stores: {
        bookmarks: [{ id: 'ok', savedAt: 1, extra: 'x' }, { id: 5, savedAt: 1 }, { id: 'x'.repeat(300), savedAt: 1 }],
        articles: [{ ...art, pdfUrl: 'javascript:alert(1)' }, { ...art, id: 'pmid:2', pdfUrl: 'https://x.org/a.pdf' }],
        evil: [{ id: 'a' }],
      },
      localStorage: { 'omfs-my-topics': '[]', 'omfs-settings': '{"ncbiApiKey":"k"}', other: 'x' },
    });
    expect(b.stores.bookmarks).toEqual([{ id: 'ok', savedAt: 1 }]);
    expect(b.stores.articles!.map((a) => (a as Article).id)).toEqual(['pmid:2']);
    expect(Object.keys(b.stores)).not.toContain('evil');
    expect(b.localStorage).toEqual({ 'omfs-my-topics': '[]' });
  });
});
