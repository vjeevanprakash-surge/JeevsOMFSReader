import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import KeyResultChart from '../components/KeyResultChart';
import StudyBadge from '../components/StudyBadge';
import { checklistFor } from '../data/checklists';
import { loadArticle } from '../lib/article';
import { toVancouver } from '../lib/citation';
import { getNote, type Answer, type Note, type Pico } from '../lib/db';
import { formatDate } from '../lib/format';
import { writeNote } from '../lib/notes';
import { draftPico } from '../lib/pico';
import { canChart, quickTake } from '../lib/quicktake';
import { articlePath, parseArticleId } from '../lib/routes';
import { articleUrl } from '../lib/share';
import type { Article } from '../lib/types';

const SAVE_AFTER_MS = 600;
const PICO_LABELS: [keyof Pico, string][] = [
  ['population', 'Population'],
  ['intervention', 'Intervention / exposure'],
  ['comparison', 'Comparison'],
  ['outcome', 'Outcome'],
];
const ANSWERS: [Answer, string][] = [
  ['yes', 'Yes'],
  ['no', 'No'],
  ['unclear', 'Unclear'],
];

/** The sheet as plain text, for sharing in a message or email. */
function summary(a: Article, n: Note, pico: Pico) {
  const list = checklistFor(a.studyType);
  const lines = [
    `Journal club: ${a.title}`,
    toVancouver(a),
    '',
    ...PICO_LABELS.map(([k, label]) => `${label}: ${pico[k] || '—'}`),
    '',
    `${list.name}:`,
    ...list.items.map((i) => `- ${i.q} ${n.appraisal?.[i.id] ? n.appraisal[i.id]!.toUpperCase() : '—'}`),
  ];
  if (n.bottomLine?.trim()) lines.push('', `Bottom line: ${n.bottomLine.trim()}`);
  if (n.text.trim()) lines.push('', `Notes: ${n.text.trim()}`);
  lines.push('', articleUrl(a.id));
  return lines.join('\n');
}

/** Journal club: a one-page appraisal sheet for a paper, saved on this device, to print or share. */
export default function ClubPage() {
  const id = parseArticleId(useParams()['*']);
  const navigate = useNavigate();
  const passed = (useLocation().state as { article?: Article } | null)?.article;
  const [a, setA] = useState<Article | null | undefined>(passed?.id === id ? passed : undefined);
  const [note, setNote] = useState<Note | null>(null);
  const [state, setState] = useState<'' | 'saving' | 'saved' | 'copied'>('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef<Note | null>(null);

  useEffect(() => {
    if (passed?.id !== id) loadArticle(id).then((x) => setA(x ?? null)).catch(() => setA(null));
    getNote(id)
      .then((n) => setNote(n ?? { id, text: '', updatedAt: 0 }))
      .catch(() => setNote({ id, text: '', updatedAt: 0 }));
  }, [id, passed]);

  useEffect(
    () => () => {
      if (timer.current && latest.current) {
        clearTimeout(timer.current);
        void writeNote(latest.current);
      }
    },
    [],
  );

  if (a === undefined || !note) return <p className="empty">Loading…</p>;
  if (a === null)
    return (
      <p className="empty">
        Article not found. <Link to="/browse">Back to browse</Link>
      </p>
    );

  const pico = note.pico ?? draftPico(a.abstract);
  const list = checklistFor(a.studyType);
  const take = quickTake(a);
  const answered = list.items.filter((i) => note.appraisal?.[i.id]).length;

  const update = (patch: Partial<Note>) => {
    const n = { ...note, ...patch };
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

  const share = async () => {
    const text = summary(a, note, pico);
    if (navigator.share) {
      try {
        await navigator.share({ title: `Journal club: ${a.title}`, text });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      // Nothing more to try.
    }
  };

  return (
    <article className="club">
      <div className="club-bar no-print">
        <button type="button" className="back" onClick={() => navigate(-1)}>
          ← Back
        </button>
        <span className="muted club-state" aria-live="polite">
          {state === 'saving' ? 'Saving…' : state === 'saved' ? '✓ Saved on this device' : state === 'copied' ? 'Copied to the clipboard' : ''}
        </span>
        <button type="button" className="btn" onClick={() => window.print()}>
          🖨 Print / PDF
        </button>
        <button type="button" className="btn btn-primary" onClick={share}>
          ↗ Share
        </button>
      </div>

      <header className="club-head">
        <p className="eyebrow">Journal club</p>
        <h1>{a.title}</h1>
        <p className="club-cite">
          <StudyBadge type={a.studyType} /> {a.journalTitle} · {formatDate(a.pubDate)}
          {a.doi && <> · doi:{a.doi}</>}
        </p>
        <p className="muted club-authors">{a.authors.map((x) => `${x.first} ${x.last}`.trim()).join(', ')}</p>
      </header>

      <section className="club-section" aria-labelledby="pico-title">
        <h2 id="pico-title">PICO</h2>
        {!note.pico && <p className="muted club-hint no-print">Drafted from the abstract. Correct anything that’s off.</p>}
        <div className="pico">
          {PICO_LABELS.map(([k, label]) => (
            <label key={k} className="pico-box">
              <span>{label}</span>
              <textarea value={pico[k]} rows={3} maxLength={5000} onChange={(e) => update({ pico: { ...pico, [k]: e.target.value } })} />
              {/* Printed as text: text boxes don't grow to fit on paper in every browser. */}
              <span className="print-text">{pico[k] || '—'}</span>
            </label>
          ))}
        </div>
      </section>

      {take && (
        <section className="club-section" aria-labelledby="result-title">
          <h2 id="result-title">Key result</h2>
          {canChart(take.result) ? (
            <KeyResultChart result={take.result} context={take.context} />
          ) : (
            take.keyNumber && <p className="short-number">{take.keyNumber}</p>
          )}
          <p className="club-take">{take.text}</p>
        </section>
      )}

      <section className="club-section" aria-labelledby="check-title">
        <h2 id="check-title">
          {list.name}{' '}
          <span className="muted club-count">
            {answered}/{list.items.length}
          </span>
        </h2>
        <ol className="checklist">
          {list.items.map((item) => (
            <li key={item.id}>
              <span className="check-q">{item.q}</span>
              <span className="seg check-a" role="group" aria-label={item.q}>
                {ANSWERS.map(([v, label]) => {
                  const on = note.appraisal?.[item.id] === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      className={`${on ? 'active' : ''} ans-${v}`}
                      aria-pressed={on}
                      onClick={() => {
                        const next = { ...note.appraisal };
                        if (on) delete next[item.id];
                        else next[item.id] = v;
                        update({ appraisal: next });
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section className={`club-section ${note.bottomLine?.trim() ? '' : 'is-empty'}`} aria-labelledby="bottom-title">
        <h2 id="bottom-title">Bottom line for practice</h2>
        <textarea
          className="note-text"
          value={note.bottomLine ?? ''}
          rows={3}
          maxLength={5000}
          placeholder="Will this change what you do? For which patients?"
          onChange={(e) => update({ bottomLine: e.target.value })}
        />
        <p className="print-text">{note.bottomLine}</p>
      </section>

      <section className={`club-section ${note.text.trim() ? '' : 'is-empty no-print'}`} aria-labelledby="notes-title">
        <h2 id="notes-title">Notes</h2>
        <textarea
          className="note-text"
          value={note.text}
          rows={3}
          maxLength={20_000}
          placeholder="Questions for the group, points of discussion…"
          onChange={(e) => update({ text: e.target.value })}
        />
        <p className="print-text">{note.text}</p>
      </section>

      <p className="muted club-foot">
        <Link className="no-print" to={articlePath(a.id)} state={{ article: a }}>
          Open the paper →
        </Link>
        <span className="print-only">{articleUrl(a.id)}</span>
      </p>
    </article>
  );
}
