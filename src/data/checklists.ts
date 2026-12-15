/**
 * Short appraisal checklists for journal club, by study design. Condensed from the questions
 * CONSORT (trials), PRISMA/AMSTAR 2 (reviews) and STROBE (observational studies) ask; not the full
 * reporting guidelines.
 */
export interface Checklist {
  id: string;
  name: string;
  items: { id: string; q: string }[];
}

const RCT: Checklist = {
  id: 'rct',
  name: 'Randomised trial (CONSORT-style)',
  items: [
    { id: 'rct-question', q: 'Is the question clear (population, intervention, comparison, outcome)?' },
    { id: 'rct-random', q: 'Was allocation truly random?' },
    { id: 'rct-conceal', q: 'Was allocation concealed from those enrolling patients?' },
    { id: 'rct-baseline', q: 'Were the groups similar at the start?' },
    { id: 'rct-blind', q: 'Were patients, clinicians and assessors blinded (where possible)?' },
    { id: 'rct-followup', q: 'Was follow-up complete enough (loss under ~20%)?' },
    { id: 'rct-itt', q: 'Were patients analysed in the groups they were randomised to (intention to treat)?' },
    { id: 'rct-power', q: 'Was the trial large enough (sample size calculation met)?' },
    { id: 'rct-effect', q: 'Is the effect large and precise enough to matter clinically?' },
    { id: 'rct-apply', q: 'Do the results apply to my patients?' },
  ],
};

const REVIEW: Checklist = {
  id: 'review',
  name: 'Systematic review / meta-analysis (PRISMA / AMSTAR-style)',
  items: [
    { id: 'sr-question', q: 'Is the question focused (PICO) and the protocol registered?' },
    { id: 'sr-search', q: 'Was the search comprehensive (several databases, grey literature, no language limits)?' },
    { id: 'sr-selection', q: 'Were study selection and data extraction done in duplicate?' },
    { id: 'sr-rob', q: 'Was the risk of bias of each study assessed, and taken into account?' },
    { id: 'sr-pooling', q: 'Was it reasonable to combine the studies (heterogeneity examined)?' },
    { id: 'sr-pubbias', q: 'Was publication bias considered?' },
    { id: 'sr-certainty', q: 'Is the certainty of evidence rated (e.g. GRADE)?' },
    { id: 'sr-apply', q: 'Do the results apply to my patients?' },
  ],
};

const OBSERVATIONAL: Checklist = {
  id: 'observational',
  name: 'Cohort / observational study (STROBE-style)',
  items: [
    { id: 'obs-question', q: 'Is the question and study design clearly stated?' },
    { id: 'obs-selection', q: 'Were participants selected in a way that avoids bias?' },
    { id: 'obs-exposure', q: 'Were exposure and outcome measured accurately and the same way in all groups?' },
    { id: 'obs-confound', q: 'Were the main confounders identified and adjusted for?' },
    { id: 'obs-followup', q: 'Was follow-up long and complete enough?' },
    { id: 'obs-precision', q: 'Are the results precise (confidence intervals reported)?' },
    { id: 'obs-apply', q: 'Do the results apply to my patients?' },
  ],
};

const GENERAL: Checklist = {
  id: 'general',
  name: 'General appraisal',
  items: [
    { id: 'gen-question', q: 'Is the question clear and relevant to practice?' },
    { id: 'gen-design', q: 'Is the design suited to the question?' },
    { id: 'gen-methods', q: 'Are the methods described well enough to repeat?' },
    { id: 'gen-bias', q: 'Are the main sources of bias addressed?' },
    { id: 'gen-results', q: 'Do the results support the conclusions?' },
    { id: 'gen-apply', q: 'Do the results apply to my patients?' },
  ],
};

export function checklistFor(studyType?: string): Checklist {
  if (studyType === 'rct' || studyType === 'trial') return RCT;
  if (studyType === 'meta' || studyType === 'sr') return REVIEW;
  if (studyType === 'observational') return OBSERVATIONAL;
  return GENERAL;
}
