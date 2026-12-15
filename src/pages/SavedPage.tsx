import { useCallback, useEffect, useState } from 'react';
import ArticleCard from '../components/ArticleCard';
import { downloadText, toBibtex, toVancouver } from '../lib/citation';
import { allLists, allNotes, bookmarkedArticles, deleteList, getArticle, saveList, type ReadingList } from '../lib/db';
import { downloadBackup, lastBackup } from '../lib/backup';
import type { Article } from '../lib/types';

const BACKUP_NUDGE_AFTER = 10;
const backupDue = () => Date.now() - (lastBackup() ?? 0) > 30 * 864e5;
const slug = (s: string) => s.toLowerCase().replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'list';

/** Citations with the reader's notes under them. */
function vancouver(articles: Article[], notes: Map<string, string>) {
  return articles.map((a, i) => `${i + 1}. ${toVancouver(a)}${notes.get(a.id) ? `\n   Note: ${notes.get(a.id)!.replace(/\n/g, '\n   ')}` : ''}`).join('\n');
}
function bibtex(articles: Article[], notes: Map<string, string>) {
  return articles
    .map((a) => {
      const n = notes.get(a.id);
      return n ? toBibtex(a).replace(/\n}$/, `,\n  note = {${n.replace(/[{}\\]/g, '').replace(/\s+/g, ' ')}}\n}`) : toBibtex(a);
    })
    .join('\n\n');
}

export default function SavedPage() {
  const [all, setAll] = useState<Article[] | null>(null);
  const [lists, setLists] = useState<ReadingList[]>([]);
  const [notes, setNotes] = useState(new Map<string, string>());
  const [tab, setTab] = useState('all');
  const [listArticles, setListArticles] = useState<Article[]>([]);

  const reload = useCallback(() => {
    bookmarkedArticles().then(setAll).catch(() => setAll([]));
    allLists().then(setLists).catch(() => undefined);
    allNotes()
      .then((n) => setNotes(new Map(n.filter((x) => x.text.trim()).map((x) => [x.id, x.text.trim()]))))
      .catch(() => undefined);
  }, []);
  useEffect(reload, [reload]);

  const list = lists.find((l) => l.id === tab);
  useEffect(() => {
    if (!list) return;
    Promise.all(list.articleIds.map((id) => getArticle(id)))
      .then((a) => setListArticles(a.filter(Boolean) as Article[]))
      .catch(() => setListArticles([]));
  }, [list]);

  const articles = list ? listArticles : all;
  const base = list ? `omfs-${slug(list.name)}` : 'omfs-saved';

  const rename = async () => {
    if (!list) return;
    const name = prompt('Rename list', list.name)?.trim();
    if (!name || name === list.name) return;
    await saveList({ ...list, name: name.slice(0, 80) });
    reload();
  };
  const remove = async () => {
    if (!list || !confirm(`Delete the list “${list.name}”? The papers stay in Saved.`)) return;
    await deleteList(list.id);
    setTab('all');
    reload();
  };

  return (
    <>
      <div className="page-head">
        <h1>Saved</h1>
        <p className="lede">Saved articles stay on this device and are available offline.</p>
      </div>
      {all && all.length > BACKUP_NUDGE_AFTER && backupDue() && (
        <p className="muted backup-nudge">
          Last backup: {lastBackup() ? new Date(lastBackup()!).toLocaleDateString() : 'never'} ·{' '}
          <button type="button" className="linkish" onClick={() => void downloadBackup().then(reload)}>
            Download a backup
          </button>
        </p>
      )}
      {lists.length > 0 && (
        <div className="seg saved-tabs" role="group" aria-label="Reading lists">
          <button type="button" className={tab === 'all' ? 'active' : ''} aria-pressed={tab === 'all'} onClick={() => setTab('all')}>
            All ({all?.length ?? 0})
          </button>
          {lists.map((l) => (
            <button key={l.id} type="button" className={tab === l.id ? 'active' : ''} aria-pressed={tab === l.id} onClick={() => setTab(l.id)}>
              {l.name} ({l.articleIds.length})
            </button>
          ))}
        </div>
      )}
      {list && (
        <div className="list-tools">
          <h2>{list.name}</h2>
          <button type="button" className="btn" onClick={rename}>
            Rename
          </button>
          <button type="button" className="btn" onClick={remove}>
            Delete list
          </button>
        </div>
      )}
      {articles && articles.length > 0 && (
        <div className="actions">
          <button type="button" className="btn" onClick={() => downloadText(`${base}-vancouver.txt`, vancouver(articles, notes))}>
            ⤓ Export {list ? 'list' : 'all'} — Vancouver
          </button>
          <button type="button" className="btn" onClick={() => downloadText(`${base}-bibtex.txt`, bibtex(articles, notes))}>
            ⤓ Export {list ? 'list' : 'all'} — BibTeX
          </button>
        </div>
      )}
      {articles === null ? (
        <p className="empty">Loading…</p>
      ) : articles.length ? (
        <div className="grid">
          {articles.map((a, i) => (
            <ArticleCard key={a.id} article={a} index={i} note={notes.get(a.id)} noteIsMine />
          ))}
        </div>
      ) : list ? (
        <p className="empty">This list is empty. Open a paper and tap ☰ Add to list.</p>
      ) : (
        <p className="empty">Nothing saved yet. Tap ☆ on any article to keep it here.</p>
      )}
    </>
  );
}
