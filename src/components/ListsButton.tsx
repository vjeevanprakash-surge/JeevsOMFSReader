import { useState, type FormEvent } from 'react';
import { allLists, newList, toggleInList, type ReadingList } from '../lib/db';
import Sheet from './Sheet';

/** "Add to list" on the article page: tick the reading lists this paper belongs in. */
export default function ListsButton({ id }: { id: string }) {
  const [lists, setLists] = useState<ReadingList[] | null>(null);
  const [name, setName] = useState('');
  const open = () => allLists().then(setLists).catch(() => setLists([]));
  const count = lists?.filter((l) => l.articleIds.includes(id)).length;

  const toggle = async (l: ReadingList, on: boolean) => {
    await toggleInList(l.id, id, on);
    setLists(await allLists());
  };
  const create = async (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    const l = await newList(n.slice(0, 80));
    await toggleInList(l.id, id, true);
    setName('');
    setLists(await allLists());
  };

  return (
    <>
      <button type="button" className="btn" onClick={open}>
        ☰ Add to list{count ? ` (${count})` : ''}
      </button>
      {lists && (
        <Sheet title="Reading lists" onClose={() => setLists(null)}>
          {lists.length ? (
            <ul className="list-picks">
              {lists.map((l) => (
                <li key={l.id}>
                  <label className="toggle">
                    <input type="checkbox" checked={l.articleIds.includes(id)} onChange={(e) => void toggle(l, e.target.checked)} />
                    <span>
                      {l.name} <span className="muted">({l.articleIds.length})</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No lists yet. Make one for journal club, a thesis or a topic you’re reading up on.</p>
          )}
          <form className="list-new" onSubmit={create}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New list name" aria-label="New list name" maxLength={80} />
            <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
              Add
            </button>
          </form>
          <p className="muted list-hint">Papers in a list are also saved.</p>
        </Sheet>
      )}
    </>
  );
}
