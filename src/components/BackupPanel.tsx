import { useRef, useState } from 'react';
import { BackupError, downloadBackup, lastBackup, restoreFromFile } from '../lib/backup';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Settings → Your data: download everything as one file, or restore from one. */
export default function BackupPanel() {
  const [msg, setMsg] = useState('');
  const [last, setLast] = useState(lastBackup);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const download = async () => {
    setBusy(true);
    try {
      await downloadBackup();
      setLast(lastBackup());
      setMsg('Backup downloaded. Keep it somewhere safe, such as your files or email to yourself.');
    } catch {
      setMsg('Couldn’t make the backup. Please try again.');
    }
    setBusy(false);
  };

  const restore = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const r = await restoreFromFile(f);
      setMsg(
        `Restored ${plural(r.saved, 'saved paper')}, ${plural(r.reads, 'read')}, ${plural(r.notes, 'note')} and ${plural(r.lists, 'list')}.` +
          ' Anything already here was kept.',
      );
    } catch (e) {
      setMsg(e instanceof BackupError ? e.message : 'Couldn’t read that file.');
    }
    setBusy(false);
    if (file.current) file.current.value = '';
  };

  return (
    <section className="panel" aria-labelledby="data-title">
      <h2 id="data-title">Your data</h2>
      <p className="muted">
        Saved papers, reading lists, notes, your streak and My topics live only on this device. Download a backup to
        move them to a new phone or keep them safe. Your NCBI key and contact email are not included.
      </p>
      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={download} disabled={busy}>
          ⤓ Download backup
        </button>
        <button type="button" className="btn" onClick={() => file.current?.click()} disabled={busy}>
          ⤒ Restore from file
        </button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => restore(e.target.files?.[0])} />
      </div>
      <p className="muted backup-last">Last backup: {last ? new Date(last).toLocaleDateString() : 'never'}</p>
      {msg && (
        <p className="backup-msg" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}
