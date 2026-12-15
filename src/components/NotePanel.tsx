import { useEffect, useRef, useState } from 'react';
import { getNote, type Note } from '../lib/db';
import { writeNote } from '../lib/notes';

const SAVE_AFTER_MS = 600;

/** "My note" on the article page: private, on this device, saved as you type. */
export default function NotePanel({ id }: { id: string }) {
  const [note, setNote] = useState<Note | null>(null);
  const [state, setState] = useState<'' | 'saving' | 'saved'>('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef<Note | null>(null);

  useEffect(() => {
    getNote(id)
      .then((n) => setNote(n ?? { id, text: '', updatedAt: 0 }))
      .catch(() => setNote({ id, text: '', updatedAt: 0 }));
  }, [id]);

  // Save straight away when leaving the page mid-sentence.
  useEffect(
    () => () => {
      if (timer.current && latest.current) {
        clearTimeout(timer.current);
        void writeNote(latest.current);
      }
    },
    [],
  );

  if (!note) return null;
  const change = (text: string) => {
    const n = { ...note, text };
    setNote(n);
    latest.current = n;
    setState('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      writeNote(n)
        .then(() => setState('saved'))
        .catch(() => setState(''));
    }, SAVE_AFTER_MS);
  };

  return (
    <section className="abstract note-panel" aria-labelledby="note-title">
      <div className="note-head">
        <h2 id="note-title">My note</h2>
        <span className="muted note-state" aria-live="polite">
          {state === 'saving' ? 'Saving…' : state === 'saved' ? '✓ Saved on this device' : ''}
        </span>
      </div>
      <textarea
        className="note-text"
        value={note.text}
        onChange={(e) => change(e.target.value)}
        placeholder="Why it matters, what to try, a question for journal club… Only you can see this."
        rows={4}
        maxLength={20_000}
      />
    </section>
  );
}
