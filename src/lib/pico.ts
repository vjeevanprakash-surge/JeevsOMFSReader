import type { Pico } from './db';
import { sentences } from './quicktake';

/**
 * A first draft of PICO from the abstract, for the journal-club sheet. Structured abstracts often
 * label the parts; otherwise the likeliest sentence for each is picked. The reader edits it.
 */
const LABELS: Record<keyof Pico, RegExp> = {
  population: /^(patients?|participants?|population|subjects?|study population|setting and participants|eligibility criteria|study selection)\b/i,
  intervention: /^(interventions?|exposures?|treatments?)\b/i,
  comparison: /^(comparisons?|comparators?|controls?)\b/i,
  outcome: /^(main outcomes?|outcomes?|primary outcomes?|main outcome measures?|outcome measures?)\b/i,
};
const CUES: Record<keyof Pico, RegExp> = {
  population:
    /\b\d[\d,]*\s+(patients|participants|children|adults|subjects|cases|individuals|teeth|implants|studies|trials)\b|^(patients|participants|subjects|children|adults)\b|\b(patients|participants|children|adults) (with|undergoing|aged|who)\b|\b(eligib|inclusion criteria|enrolled|recruited)/i,
  intervention: /\b(randomi[sz]ed|randomly assigned|received|underwent|treated with|allocated|assigned to|test (group|side)|intervention group|effects? of)\b/i,
  comparison: /\b(versus|vs\.?|compared (with|to)|compare|control (group|side|sides|arm)|contralateral|placebo|sham)\b/i,
  outcome: /\b(primary (outcome|end ?point)|outcomes?|assessed|measured|evaluat\w*|effects? of .+ on)\b/i,
};
const PRIMARY = /\bprimary (outcome|end ?point)/i;
const OBJECTIVE = /^(background|objectives?|purpose|aims?|introduction|context|importance)\b/i;
const METHODS = /^(methods?|materials and methods|patients and methods|study design|design|methodology|setting)\b/i;
const RESULTS = /^(results?|findings)\b/i;
/** Where to look for each part, in order. */
const ORDER: Record<keyof Pico, ('methods' | 'objective' | 'results')[]> = {
  population: ['methods', 'results', 'objective'],
  intervention: ['methods', 'objective'],
  comparison: ['methods', 'objective', 'results'],
  outcome: ['methods', 'objective', 'results'],
};
const MAX_WORDS = 45;

function clip(s: string) {
  const w = s.split(/\s+/);
  return w.length > MAX_WORDS ? `${w.slice(0, MAX_WORDS).join(' ')}…` : s;
}

export function draftPico(abstract: string): Pico {
  const parts = abstract.split('\n\n').map((p) => {
    const m = p.match(/^([A-Z][A-Za-z ,&/-]+): (.*)$/s);
    return m ? { label: m[1].trim(), text: m[2].trim() } : { label: '', text: p.trim() };
  });
  const pico: Pico = { population: '', intervention: '', comparison: '', outcome: '' };
  const keys = Object.keys(pico) as (keyof Pico)[];

  for (const k of keys) {
    const sec = parts.find((p) => LABELS[k].test(p.label));
    if (sec) pico[k] = clip(sec.text);
  }
  // Unlabelled: one sentence per part, from the methods first (the results and conclusions say what
  // was found, not what was studied).
  const pool = (re: RegExp) => parts.filter((p) => re.test(p.label)).flatMap((p) => sentences(p.text));
  const unlabelled = parts.filter((p) => !p.label).flatMap((p) => sentences(p.text));
  const pools = { methods: [...pool(METHODS), ...unlabelled], objective: pool(OBJECTIVE), results: pool(RESULTS) };
  const used = new Set(Object.values(pico).filter(Boolean));
  const take = (k: keyof Pico, s: string | undefined) => {
    if (!s) return;
    pico[k] = clip(s);
    used.add(s);
  };
  if (!pico.outcome) take('outcome', [...pools.methods, ...pools.objective].find((x) => PRIMARY.test(x)));
  for (const k of keys) {
    if (pico[k]) continue;
    take(k, ORDER[k].flatMap((o) => pools[o]).find((x) => CUES[k].test(x) && !used.has(x)));
  }
  return pico;
}
