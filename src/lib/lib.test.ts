import xml from './__fixtures__/pubmed.xml?raw';
import { describe, expect, it } from 'vitest';
import { JOURNALS, journalById } from '../data/journals';
import { classify } from '../data/topics';
import { toBibtex, toVancouver } from './citation';
import { mapCrossrefWork } from './crossref';
import { isNew } from './pdf';
import { buildPubmedTerm, parsePubmedXml } from './pubmed';
import type { Article } from './types';


describe('parsePubmedXml', () => {
  const [a] = parsePubmedXml(xml);

  it('reads identifiers from the article, not its reference list', () => {
    expect(a.pmid).toBe('42723089');
    expect(a.pmcid).toBe('PMC13560194');
    expect(a.doi).toBe('10.1186/s13005-026-00650-w');
  });

  it('maps the journal by ISSN and reads metadata', () => {
    expect(a.journalId).toBe('hfm');
    expect(a.title).toMatch(/^Evaluation of precision.*digital models$/);
    expect(a.pubDate).toBe('2026-09-09');
    expect(a.authors[0]).toEqual({ last: 'Schell', first: 'Juliana-Theresa', initials: 'JT' });
    expect(a.authors).toHaveLength(6);
    expect(a.abstract).toMatch(/^BACKGROUND: Children born/);
  });

  it('labels topics from text and MeSH', () => {
    expect(a.topics).toContain('Cleft & Craniofacial');
    expect(a.topics).toContain('Imaging & 3D');
  });
});

describe('buildPubmedTerm', () => {
  it('ANDs broad journals with the OMFS relevance filter, and adds filters', () => {
    const term = buildPubmedTerm([journalById('joms')!, journalById('oraldis')!], {
      page: 0, topic: 'tmj', yearFrom: 2024, yearTo: 2025, author: 'Smith J',
    });
    expect(term).toContain('(0278-2391[is] OR 1531-5053[is])');
    expect(term).toMatch(/\(\(1354-523X\[is\] OR 1601-0825\[is\]\) AND \("Surgery, Oral"/);
    expect(term).toContain('Temporomandibular');
    expect(term).toContain('2024:2025[dp]');
    expect(term).toContain('Smith J[au]');
  });
});

describe('mapCrossrefWork', () => {
  it('maps a Crossref work and detects CC licences as open access', () => {
    const a = mapCrossrefWork(
      {
        DOI: '10.1002/ORS.1',
        title: ['Third molar <i>surgery</i> outcomes'],
        abstract: '<jats:p>Abstract An audit.</jats:p>',
        author: [{ given: 'Anna Maria', family: 'Jones' }],
        published: { 'date-parts': [[2025, 3]] },
        license: [{ URL: 'http://creativecommons.org/licenses/by/4.0/' }],
      },
      journalById('oralsurg')!,
    );
    expect(a.id).toBe('doi:10.1002/ors.1');
    expect(a.title).toBe('Third molar surgery outcomes');
    expect(a.abstract).toBe('An audit.');
    expect(a.authors[0].initials).toBe('AM');
    expect(a.pubDate).toBe('2025-03-01');
    expect(a.isOpenAccess).toBe(true);
    expect(a.topics).toContain('Dentoalveolar');
  });
});

describe('citations', () => {
  const [a] = parsePubmedXml(xml);

  it('formats Vancouver', () => {
    expect(toVancouver(a)).toBe(
      'Schell JT, Braumann B, Kruse T, Achterrath S, Shamlian TN, Graf I. Evaluation of precision and trueness of intraoral scanners for newborns with cleft lip and palate: 3D analysis of digital models. Head Face Med. 2026 Sep;22(1):75. doi:10.1186/s13005-026-00650-w PMID: 42723089.',
    );
  });

  it('formats BibTeX', () => {
    const bib = toBibtex(a);
    expect(bib).toMatch(/^@article\{schell2026evaluation,/);
    expect(bib).toContain('author = {Schell, Juliana-Theresa and Braumann, Bert');
    expect(bib).toContain('doi = {10.1186/s13005-026-00650-w}');
  });
});

describe('isNew', () => {
  const now = Date.parse('2026-10-15');
  const base = parsePubmedXml(xml)[0];
  it('needs a recent added date and a recent first sighting', () => {
    expect(isNew({ ...base, addedDate: '2026-10-01', firstSeen: now - 86_400_000 }, now)).toBe(true);
    expect(isNew({ ...base, addedDate: '2026-01-01', firstSeen: now }, now)).toBe(false);
    expect(isNew({ ...base, addedDate: '2026-10-01', firstSeen: now - 10 * 86_400_000 }, now)).toBe(false);
  });
});

describe('registry and topics', () => {
  it('has unique ids and well-formed ISSNs', () => {
    expect(new Set(JOURNALS.map((j) => j.id)).size).toBe(JOURNALS.length);
    for (const j of JOURNALS) for (const i of j.issns) expect(i).toMatch(/^\d{4}-\d{3}[\dX]$/);
  });

  it('falls back to Other', () => {
    expect(classify({ title: 'A survey of dental students' })).toEqual(['Other']);
    expect(classify({ title: 'Mandibular fracture fixation', abstract: 'infection rates' })).toEqual(['Trauma']);
  });
});

describe('pubmed added date', () => {
  it('uses the entrez date for sorting', () => {
    expect(parsePubmedXml(xml)[0].addedDate).toBe('2026-09-11');
  });
});

describe('crossref junk filter', () => {
  it('keeps real titles that start like front matter words', async () => {
    const { JUNK_TITLE } = await import('./crossref');
    expect(JUNK_TITLE.test('Editorial Board')).toBe(true);
    expect(JUNK_TITLE.test('BAOS Newsletter')).toBe(true);
    expect(JUNK_TITLE.test('FMii --- Table of Contents')).toBe(true);
    expect(JUNK_TITLE.test('Tocilizumab in oral mucositis')).toBe(false);
    expect(JUNK_TITLE.test('Coverage of flaps')).toBe(false);
  });
});

describe('free access', () => {
  it('adds the PubMed free full text filter when freeOnly', () => {
    expect(buildPubmedTerm([journalById('joms')!], { page: 0, freeOnly: true })).toMatch(/AND free full text\[sb\]$/);
    expect(buildPubmedTerm([journalById('joms')!], { page: 0 })).not.toContain('free full text');
  });

  it('tiers journals by free share and lists free journals first', async () => {
    const { accessTier, byFreeAccess } = await import('../data/journals');
    expect(accessTier(journalById('bmcoh')!)).toBe('free');
    expect(accessTier(journalById('jmos')!)).toBe('mixed');
    expect(accessTier(journalById('joms')!)).toBe('subscription');
    expect([...JOURNALS].sort(byFreeAccess)[0].freePct).toBe(100);
  });

  it('marks every article in a fully free journal as free', () => {
    expect(parsePubmedXml(xml)[0].isOpenAccess).toBe(true); // Head & Face Medicine
  });
});

describe('article routes', () => {
  it('keeps DOI slashes readable and survives browsers that decode the hash', async () => {
    const { articlePath, parseArticleId } = await import('./routes');
    const id = 'doi:10.1016/j.oor.2026.100804';
    expect(articlePath(id)).toBe('/article/doi:10.1016/j.oor.2026.100804');
    expect(parseArticleId('doi:10.1016/j.oor.2026.100804')).toBe(id); // decoded by the browser
    expect(parseArticleId('doi%3A10.1016%2Fj.oor.2026.100804')).toBe(id); // old encoded links
    expect(parseArticleId(articlePath('doi:10.1002/(SICI)1097#x?y').slice(9))).toBe('doi:10.1002/(SICI)1097#x?y');
    expect(parseArticleId('doi:10.1/50%off')).toBe('doi:10.1/50%off'); // literal % does not throw
  });
});

describe('study types', () => {
  it('prefers PubMed publication types, strongest first', async () => {
    const { detectStudyType } = await import('../data/studyTypes');
    expect(detectStudyType(['Journal Article', 'Review', 'Systematic Review', 'Meta-Analysis'], 'x')).toBe('meta');
    expect(detectStudyType(['Journal Article', 'Randomized Controlled Trial'], 'x')).toBe('rct');
    expect(detectStudyType(['Case Reports'], 'x')).toBe('case');
    expect(detectStudyType(['Journal Article', 'Review'], 'x')).toBe('review');
    expect(detectStudyType(['Journal Article', 'Review'], 'Third molar difficulty scales: systematic review')).toBe('sr');
  });

  it('falls back to the title when there are no publication types (Crossref)', async () => {
    const { detectStudyType } = await import('../data/studyTypes');
    expect(detectStudyType([], 'Solitary bone cysts of the anterior mandible: systematic review')).toBe('sr');
    expect(detectStudyType([], 'A case of odontogenic keratocyst')).toBe('case');
    expect(detectStudyType([], 'A retrospective cohort of 300 fractures')).toBe('observational');
    expect(detectStudyType([], 'Mandibular fracture fixation')).toBeUndefined();
  });

  it('adds the study type filter to the PubMed query', () => {
    const term = buildPubmedTerm([journalById('joms')!], { page: 0, studyType: 'rct' });
    expect(term).toContain('"randomized controlled trial"[pt]');
    expect(term).toMatch(/NOT \(\("meta-analysis"\[pt\]/); // stronger types excluded, matching the badge
  });

  it('reads publication types from PubMed XML', () => {
    expect(parsePubmedXml(xml)[0].studyType).toBeUndefined(); // fixture is a "Journal Article" lab study
  });
});

describe('classics', () => {
  it('lists each PMID once, with a note', async () => {
    const { CLASSICS } = await import('../data/classics');
    const pmids = CLASSICS.flatMap((s) => s.papers.map((p) => p.pmid));
    expect(new Set(pmids).size).toBe(pmids.length);
    for (const s of CLASSICS) for (const p of s.papers) {
      expect(p.pmid).toMatch(/^\d+$/);
      expect(p.why.length).toBeGreaterThan(20);
    }
  });
});

describe('parseFullText', async () => {
  const { parseFullText, inlineText } = await import('./fulltext');
  const jats = `<?xml version="1.0"?>
<article xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:mml="http://www.w3.org/1998/Math/MathML">
  <front><article-meta>
    <abstract abstract-type="graphical"><p>Graphical</p></abstract>
    <abstract><sec><title>Background</title><p>Why it matters.</p></sec></abstract>
  </article-meta></front>
  <body>
    <sec id="s1"><title>Methods</title>
      <p>We fixed <italic>mandibular</italic> fractures <xref ref-type="bibr" rid="CR1">1</xref> (see <xref ref-type="fig" rid="F1">Fig. 1</xref>).
        <fig id="F1"><label>Fig. 1</label><caption><p>A plate.</p></caption><graphic xlink:href="fig1"/></fig>
        Then we waited.</p>
      <sec><title>Statistics</title><p>p <inline-formula><mml:math><mml:mo>&lt;</mml:mo><mml:mn>0.05</mml:mn></mml:math></inline-formula></p>
        <table-wrap id="T1"><label>Table 1</label><table><thead><tr><th>Group</th><th colspan="2">n</th></tr></thead><tbody><tr><td>A</td><td>10</td><td>12</td></tr></tbody></table></table-wrap>
      </sec>
    </sec>
  </body>
  <back>
    <ack><p>Thanks.</p></ack>
    <ref-list><ref id="CR1"><label>1</label><element-citation><person-group><name><surname>Champy</surname><given-names>M</given-names></name></person-group><article-title>Mandibular osteosynthesis.</article-title><source>J Maxillofac Surg</source><year>1978</year><volume>6</volume><fpage>14</fpage><lpage>21</lpage><pub-id pub-id-type="pmid">274501</pub-id></element-citation></ref></ref-list>
  </back>
</article>`;
  const doc = parseFullText(jats, 'PMC1');

  it('keeps the main abstract, body sections and acknowledgements in order', () => {
    expect(doc.sections.map((s) => s.title)).toEqual(['Abstract', 'Methods', 'Acknowledgements']);
    expect(doc.sections[0].children[0].title).toBe('Background');
    expect(doc.sections[1].children[0].title).toBe('Statistics');
  });

  it('splits a paragraph around a figure nested in it', () => {
    const blocks = doc.sections[1].blocks;
    expect(blocks.map((b) => b.t)).toEqual(['p', 'fig', 'p']);
    const p = blocks[0];
    expect(p.t === 'p' && inlineText(p.c)).toBe('We fixed mandibular fractures 1 (see Fig. 1).');
    expect(p.t === 'p' && p.c.some((x) => typeof x !== 'string' && x.t === 'xref' && x.rid === 'CR1' && x.kind === 'bibr')).toBe(true);
    const fig = blocks[1];
    expect(fig.t === 'fig' && fig.label).toBe('Fig. 1');
    expect(fig.t === 'fig' && fig.src).toMatch(/\/file\/PMC1\/fig1$/);
  });

  it('reads formulas as text and tables as rows with spans', () => {
    const [p, table] = doc.sections[1].children[0].blocks;
    expect(p.t === 'p' && inlineText(p.c)).toBe('p <0.05');
    expect(table.t === 'table' && table.rows.length).toBe(2);
    expect(table.t === 'table' && table.rows[0][1]).toMatchObject({ head: true, colSpan: 2 });
  });

  it('formats element-citation references with their PubMed id', () => {
    expect(doc.references[0]).toMatchObject({ id: 'CR1', label: '1', pmid: '274501' });
    expect(doc.references[0].text).toBe('Champy M. Mandibular osteosynthesis. J Maxillofac Surg. 1978;6:14–21.');
  });
});

describe('specialty views', async () => {
  const { selectJournals, JOURNALS: all } = await import('../data/journals');
  const { HEAD_NECK_RELEVANCE_QUERY, FACIAL_RELEVANCE_QUERY } = await import('../data/specialties');
  const ids = (q: Parameters<typeof selectJournals>[0]) => selectJournals(q).map((j) => j.id);

  it('defaults to OMFS: OMFS journals plus other PubMed journals, never non-OMFS Crossref ones', () => {
    const omfs = ids({});
    expect(omfs).toContain('joms');
    expect(omfs).toContain('advoms'); // OMFS, via Crossref
    expect(omfs).toContain('sysrev'); // evidence journal, narrowed to OMFS papers
    expect(omfs).not.toContain('par'); // facial, Crossref: can't be narrowed
  });

  it('narrows other specialties to OMFS papers in the OMFS view', () => {
    const term = buildPubmedTerm([journalById('sysrev')!, journalById('fps')!], { page: 0 });
    expect(term).toMatch(/\(\(2046-4053\[is\] OR 0736-6825\[is\] OR 1098-8793\[is\]\) AND \("Surgery, Oral"/);
  });

  it('shows only a specialty’s own journals, with its own relevance filter', () => {
    const facial = selectJournals({ specialty: 'facial' });
    expect(facial.every((j) => j.specialty === 'facial')).toBe(true);
    expect(facial.map((j) => j.id)).toContain('par');
    const term = buildPubmedTerm([journalById('prs')!, journalById('fps')!], { page: 0, specialty: 'facial' });
    expect(term).toContain(`((0032-1052[is] OR 1529-4242[is]) AND ${FACIAL_RELEVANCE_QUERY})`);
    expect(term).toContain('(0736-6825[is] OR 1098-8793[is])'); // a facial journal: taken whole
    expect(buildPubmedTerm([journalById('johns')!], { page: 0, specialty: 'headneck' })).toContain(HEAD_NECK_RELEVANCE_QUERY);
  });

  it('takes a named journal as it is, and "all" covers every journal', () => {
    expect(ids({ journalIds: ['par'] })).toEqual(['par']);
    expect(ids({ specialty: 'all' })).toHaveLength(all.length);
  });

  it('has unique ids and ISSNs', () => {
    expect(new Set(all.map((j) => j.id)).size).toBe(all.length);
    const issns = all.flatMap((j) => j.issns);
    expect(new Set(issns).size).toBe(issns.length);
  });
});

describe('parseFullText: references inside the body', async () => {
  const { parseFullText } = await import('./fulltext');
  const doc = parseFullText(`<article><body>
    <sec id="s1"><title>Results</title><p>Healed.</p></sec>
    <sec id="Bib1" sec-type="ref-list"><title>References</title><sec><ref-list>
      <ref id="CR1"><label>1.</label><mixed-citation>Robles DT, Berg D. Abnormal wound healing: keloids. Clin Dermatol. 2007;25:26–32. <pub-id pub-id-type="doi">10.1016/x</pub-id></mixed-citation></ref>
    </ref-list></sec></sec>
  </body></article>`, 'PMC2');

  it('lists them as references, not as a text section', () => {
    expect(doc.sections.map((s) => s.title)).toEqual(['Results']);
    expect(doc.references).toHaveLength(1);
    expect(doc.references[0]).toMatchObject({ id: 'CR1', label: '1', doi: '10.1016/x' });
    expect(doc.references[0].text).toBe('Robles DT, Berg D. Abnormal wound healing: keloids. Clin Dermatol. 2007;25:26–32.');
  });
});

describe('changelog', async () => {
  const { CHANGELOG, APP_VERSION } = await import('../data/changelog');
  const pkg = (await import('../../package.json')).default as { version: string };

  it('lists unique versions, newest first, each with changes', () => {
    expect(new Set(CHANGELOG.map((r) => r.version)).size).toBe(CHANGELOG.length);
    const num = (v: string) => v.split('.').map(Number);
    for (let i = 1; i < CHANGELOG.length; i++) {
      const [a, b] = [num(CHANGELOG[i - 1].version), num(CHANGELOG[i].version)];
      expect(a[0] * 1000 + a[1]).toBeGreaterThan(b[0] * 1000 + b[1]);
      expect(CHANGELOG[i - 1].date >= CHANGELOG[i].date).toBe(true);
    }
    expect(CHANGELOG.every((r) => r.changes.length > 0)).toBe(true);
  });

  it('matches package.json', () => {
    expect(pkg.version.startsWith(`${APP_VERSION}.`)).toBe(true);
  });
});

describe('PubMed gap fill', async () => {
  const { relevanceMatcher, relevant, pubmedGap } = await import('./gap');
  const { FACIAL_RELEVANCE_QUERY } = await import('../data/specialties');
  const { vi, afterEach } = await import('vitest');
  const jcd = journalById('jcd')!;
  afterEach(() => vi.unstubAllGlobals());

  it('turns [tiab] terms into a whole-word matcher with wildcards', () => {
    const m = relevanceMatcher(FACIAL_RELEVANCE_QUERY);
    expect(m.test('Revision rhinoplasty outcomes')).toBe(true);
    expect(m.test('Hair transplantation in women')).toBe(true);
    expect(m.test('Nail psoriasis treated with lasers')).toBe(false);
    expect(m.test('Clear skin')).toBe(false); // "ear" only as a whole word
  });

  it('applies the journal’s relevance filter for the view', () => {
    const art = (title: string) => ({ ...mapCrossrefWork({ DOI: '10.1/x', title: [title], author: [{ family: 'A' }] }, jcd) });
    expect(relevant(art('Facial filler complications'), [jcd], { page: 0, specialty: 'facial' })).toBe(true);
    expect(relevant(art('Acne vulgaris in teens'), [jcd], { page: 0, specialty: 'facial' })).toBe(false);
  });

  it('keeps only papers PubMed does not have yet (no meeting abstracts), from 3 weeks to 6 months back', async () => {
    const urls: string[] = [];
    const works = ['10.1111/jocd.1', '10.1111/jocd.2', '10.1111/jocd.3'].map((DOI, i) => ({
      DOI, ISSN: ['1473-2130'], title: ['Facial rejuvenation trial'], author: [{ family: 'Lee' }], created: { 'date-time': '2026-09-01T00:00:00Z' },
      page: i === 2 ? 'S51-S52' : undefined, // a meeting abstract
    }));
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      urls.push(url);
      const body = String(init?.body ?? '');
      const json = url.includes('crossref')
        ? { message: { items: works, 'total-results': 2 } }
        : url.includes('esearch')
          ? { esearchresult: { idlist: body.includes('aid') ? ['99'] : [] } }
          : { result: { 99: { articleids: [{ idtype: 'doi', value: '10.1111/JOCD.1' }] } } };
      return new Response(JSON.stringify(json));
    });
    const got = await pubmedGap([jcd], { page: 0, specialty: 'facial' }, Date.parse('2026-10-28'));
    expect(got.map((a) => a.doi)).toEqual(['10.1111/jocd.2']);
    expect(decodeURIComponent(urls[0])).toContain('from-created-date:2026-04-28,until-created-date:2026-10-07');
    // Kept for the next visit: no new requests.
    const before = urls.length;
    expect((await pubmedGap([jcd], { page: 0, specialty: 'facial' }, Date.parse('2026-10-28'))).map((a) => a.doi)).toEqual(['10.1111/jocd.2']);
    expect(urls.length).toBe(before);
    expect(await pubmedGap([jcd], { page: 3 }, Date.parse('2026-10-28'))).toEqual([]);
    expect(await pubmedGap([journalById('ijoms')!], { page: 0 }, Date.parse('2026-10-28'))).toEqual([]); // not lagging
  });
});

describe('quickTake', async () => {
  const { quickTake, keyNumber } = await import('./quicktake');
  const filler = 'This sentence pads the abstract out so it reads like a real one with enough words. ';

  it('takes the conclusion of a structured abstract', () => {
    const q = quickTake(parsePubmedXml(xml)[0])!;
    expect(q.text).toMatch(/^Under in-vitro conditions, all IOS digitized neonatal maxillary anatomy/);
    expect(q.text.split(/\s+/).length).toBeLessThanOrEqual(75);
  });

  it('finds the key number: effect size with CI, then % comparison, accuracy, sample size', () => {
    expect(keyNumber('Disease-free survival improved (OR 0.53, 95% CI 0.41–0.69; p < 0.001).')).toBe('OR 0.53 (95% CI 0.41–0.69)');
    expect(keyNumber('Overall survival was unchanged (HR = 1.06).')).toBe('HR 1.06');
    expect(keyNumber('Major response was 35% vs 17% with monotherapy.')).toBe('35% vs 17%');
    expect(keyNumber('The model reached an AUC of 0.91 in validation.')).toBe('AUC 0.91');
    expect(keyNumber('We reviewed 1,234 patients treated over ten years.')).toBe('1,234 patients');
    expect(keyNumber('No figures here.')).toBeUndefined();
  });

  it('prefers the Results section for the number', () => {
    const q = quickTake({
      abstract: `METHODS: We enrolled 400 patients. ${filler}\n\nRESULTS: Recurrence fell (HR 0.62, 95% CI 0.48 to 0.80). ${filler}\n\nCONCLUSIONS: Adjuvant therapy lowers recurrence.`,
    })!;
    expect(q.keyNumber).toBe('HR 0.62 (95% CI 0.48–0.80)');
    expect(q.text).toBe('Adjuvant therapy lowers recurrence.');
  });

  it('uses the last two sentences of an unstructured abstract, and needs an abstract', () => {
    const q = quickTake({ abstract: `${filler.repeat(3)}Flap survival was 97% vs. 91% in the two groups. Early monitoring is advised.` })!;
    expect(q.text).toBe('Flap survival was 97% vs. 91% in the two groups. Early monitoring is advised.');
    expect(q.keyNumber).toBe('97% vs 91%');
    expect(quickTake({ abstract: '' })).toBeUndefined();
    expect(quickTake({ abstract: 'Too short to summarise.' })).toBeUndefined();
  });
});

describe('reading stats', async () => {
  const { readingStats } = await import('./reads');
  const now = new Date(2026, 10, 3, 15).getTime();
  const day = (n: number, h = 10) => ({ at: new Date(2026, 10, 3 - n, h).getTime() });

  it('counts a streak of consecutive days, alive until a day is missed', () => {
    expect(readingStats([day(0), day(0, 12), day(1), day(2), day(4)], now)).toMatchObject({ total: 5, today: 2, streak: 3 });
    expect(readingStats([day(1), day(2)], now).streak).toBe(2); // nothing yet today: still alive
    expect(readingStats([day(2), day(3)], now).streak).toBe(0); // yesterday missed
    expect(readingStats([], now)).toMatchObject({ total: 0, today: 0, streak: 0 });
  });

  it('gives the last 7 days, oldest first', () => {
    const w = readingStats([day(0), day(6), day(7)], now).week;
    expect(w).toHaveLength(7);
    expect(w.map((d) => d.count)).toEqual([1, 0, 0, 0, 0, 0, 1]);
  });
});

describe('high evidence', async () => {
  const { buildPubmedTerm } = await import('./pubmed');
  it('narrows PubMed to meta-analyses, systematic reviews, RCTs and guidelines', () => {
    const term = buildPubmedTerm([journalById('joms')!], { page: 0, evidence: 'high' });
    expect(term).toContain('"meta-analysis"[pt]');
    expect(term).toContain('"randomized controlled trial"[pt]');
    expect(term).not.toContain('"case reports"[pt]');
  });
});

describe('home page', async () => {
  const { homeRedirect } = await import('./routes');
  it('opens Shorts, but sends old Browse links with filters to /browse', () => {
    expect(homeRedirect('')).toBeUndefined();
    expect(homeRedirect('?spec=facial')).toBeUndefined(); // Shorts has specialties too
    expect(homeRedirect('?spec=facial&journal=jcd&all=1')).toBe('/browse?spec=facial&journal=jcd&all=1');
    expect(homeRedirect('?topic=oncology')).toBe('/browse?topic=oncology');
  });
});

describe('key result for charts', async () => {
  const { findKeyResult } = await import('./quicktake');
  it('gives numbers to draw, the label as written, and the sentence around it', () => {
    const f = findKeyResult('Methods were standard. Survival improved (HR 0.62, 95% CI 0.48 to 0.80). More text.')!;
    expect(f.result).toMatchObject({ kind: 'effect', measure: 'HR', value: 0.62, lo: 0.48, hi: 0.8, label: 'HR 0.62 (95% CI 0.48–0.80)' });
    expect(f.sentence).toBe('Survival improved (HR 0.62, 95% CI 0.48 to 0.80).');
    expect(findKeyResult('Response was 35% vs 17%.')!.result).toMatchObject({ kind: 'compare', a: 35, b: 17 });
    expect(findKeyResult('Sensitivity was 92% overall.')!.result).toMatchObject({ kind: 'accuracy', measure: 'sensitivity', value: 92, percent: true });
    expect(findKeyResult('MD -1.2 (95% CI -2.0 to -0.4) in pain scores.')!.result).toMatchObject({ value: -1.2, lo: -2, hi: -0.4 });
  });
});

describe('visits', async () => {
  const { touchVisit, lastVisit, sinceLastVisit } = await import('./visits');
  const H = 3_600_000;
  const t0 = new Date(2026, 11, 10, 9).getTime();

  it('starts a new visit after 30 minutes away', () => {
    localStorage.clear();
    touchVisit(t0);
    expect(lastVisit()).toBeUndefined();
    touchVisit(t0 + 0.25 * H); // same visit
    expect(lastVisit()).toBeUndefined();
    touchVisit(t0 + 2 * H); // a new one
    expect(lastVisit()).toBe(t0);
  });

  it('marks papers added after the last visit', () => {
    const a = { addedDate: '2026-12-11', pubDate: '2026-12-11' } as Article;
    expect(sinceLastVisit(a, t0)).toBe(true);
    expect(sinceLastVisit({ ...a, addedDate: '2026-12-09' }, t0)).toBe(false);
    expect(sinceLastVisit({ ...a, addedDate: '2026-12-10', firstSeen: t0 + H }, t0)).toBe(true);
    expect(sinceLastVisit({ ...a, addedDate: '2026-12-10', firstSeen: t0 - H }, t0)).toBe(false);
    localStorage.clear(); // no earlier visit
    expect(sinceLastVisit(a)).toBe(false);
  });
});

describe('journal club', async () => {
  const { draftPico } = await import('./pico');
  const { checklistFor } = await import('../data/checklists');

  it('takes labelled PICO sections from a structured abstract', () => {
    const p = draftPico(
      'BACKGROUND: Dry socket is common.\n\nPARTICIPANTS: 120 adults having third molars removed.\n\nINTERVENTIONS: Chlorhexidine gel versus placebo gel.\n\nMAIN OUTCOME MEASURES: Alveolar osteitis at day 7.\n\nRESULTS: Fewer cases.\n\nCONCLUSIONS: It helps.',
    );
    expect(p.population).toBe('120 adults having third molars removed.');
    expect(p.intervention).toMatch(/^Chlorhexidine/);
    expect(p.outcome).toBe('Alveolar osteitis at day 7.');
  });

  it('falls back to likely sentences', () => {
    const p = draftPico(
      'We enrolled 84 patients with mandibular fractures. Patients were randomized to titanium or resorbable plates. The primary outcome was infection at 6 weeks. Infection was rare. Both work.',
    );
    expect(p.population).toMatch(/84 patients/);
    expect(p.intervention).toMatch(/randomized to/);
    expect(p.outcome).toMatch(/primary outcome/);
  });

  it('works on the fixture abstract without throwing', () => {
    const [a] = parsePubmedXml(xml);
    const p = draftPico(a.abstract);
    expect(Object.values(p).some(Boolean)).toBe(true);
  });

  it('picks the checklist by study type', () => {
    expect(checklistFor('rct').id).toBe('rct');
    expect(checklistFor('meta').id).toBe('review');
    expect(checklistFor('sr').id).toBe('review');
    expect(checklistFor('observational').id).toBe('observational');
    expect(checklistFor(undefined).id).toBe('general');
  });
});
