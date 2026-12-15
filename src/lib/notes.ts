import { useEffect, useReducer } from 'react';
import { allNotes, saveNote, type Note } from './db';

/** Ids of papers with a note, loaded once and kept current by writeNote (for the 📝 on cards). */
let ids: Set<string> | undefined;
let loading: Promise<void> | undefined;
const listeners = new Set<() => void>();
const EMPTY = new Set<string>();

function load() {
  return (loading ??= allNotes()
    .then((n) => {
      ids = new Set(n.filter((x) => x.text.trim()).map((x) => x.id));
      listeners.forEach((fn) => fn());
    })
    .catch(() => undefined));
}

export async function writeNote(n: Note) {
  await saveNote(n);
  (ids ??= new Set())[n.text.trim() ? 'add' : 'delete'](n.id);
  listeners.forEach((fn) => fn());
}

export function refreshNoteIds() {
  loading = undefined;
  return load();
}

export function useNoteIds(): Set<string> {
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    listeners.add(rerender);
    void load();
    return () => void listeners.delete(rerender);
  }, []);
  return ids ?? EMPTY;
}
