// Rule layer: severity levels, red flags, progress engine, routine decision tables.
// Pure functions only (no DOM, no storage) so they are predictable, testable and auditable.
// Safety-critical logic lives here, never in a model.

import { PRODUCTS, RETINOID_RX } from './content.js';
import { isCare, assessCare, initialCarePlan, buildCareRoutine, adaptCare } from './care.js';

const DAY = 24 * 60 * 60 * 1000;
export const daysBetween = (a, b) => Math.floor((new Date(b) - new Date(a)) / DAY);
export const weeksBetween = (a, b) => (new Date(b) - new Date(a)) / (7 * DAY);

// ---------- Lesion counts and acne grade ----------

export const emptyCounts = () => ({ comedone: 0, papule: 0, pustule: 0, nodule: 0, mark: 0 });

export function countLesions(markers = []) {
  const c = emptyCounts();
  for (const m of markers) if (m.type in c) c[m.type] += 1;
  return c;
}

export const inflammatory = (c) => (c.papule || 0) + (c.pustule || 0);
export const acneTotal = (c) => inflammatory(c) + (c.comedone || 0);

/**
 * GEA-style 0–5 estimate from whole-face counts. Thresholds are a heuristic for the
 * concept phase, to be calibrated against dermatologist labels (Cohen's kappa).
 * 0 clear · 1 almost clear · 2 mild · 3 moderate · 4 severe · 5 very severe (nodules)
 */
export function acneGrade(c) {
  if ((c.nodule || 0) > 0) return 5;
  const inf = inflammatory(c);
  const tot = acneTotal(c);
  if (tot === 0) return 0;
  if (tot <= 5 && inf <= 2) return 1;
  if (inf <= 10 && tot <= 30) return 2;
  if (inf <= 30) return 3;
  return 4;
}

// Interview self-estimate, used before the first scan.
export const SPOT_ESTIMATE = { none: 0, few: 3, several: 12, many: 25 };
export const COMEDONE_ESTIMATE = { none: 0, few: 5, many: 20 };

export function estimatedCounts(answers = {}) {
  const c = emptyCounts();
  const inf = SPOT_ESTIMATE[answers.redSpots] ?? 0;
  c.papule = Math.ceil(inf / 2);
  c.pustule = Math.floor(inf / 2);
  c.comedone = COMEDONE_ESTIMATE[answers.comedones] ?? 0;
  c.nodule = answers.nodules ? 1 : 0;
  c.mark = answers.marks ? 3 : 0;
  return c;
}

// ---------- Red flags (hard-coded, never left to the AI) ----------

export const RED_FLAG_TEXT = {
  moleChange: 'A mole or spot that is changing, asymmetric or bleeding needs a dermatologist. An app must never judge it.',
  painFeverPus: 'Pain, fever or pus can mean infection and needs a doctor.',
  rapidSpread: 'A rash or breakout that spreads quickly needs a doctor.',
  eye: 'Symptoms involving the eyes need a doctor.',
  pregnancyRx: 'During pregnancy, questions about acne medication must go to your doctor or pharmacist.',
  noImprovement: 'No improvement after two routine adaptations: time for a dermatologist.',
  hormonal: 'Acne together with other hormonal signs should be checked by a doctor.',
};

export function redFlags(passport, progress) {
  const s = passport.safety || {};
  const c = passport.concerns || {};
  const flags = [];
  if (s.moleChange) flags.push('moleChange');
  if (s.painFeverPus) flags.push('painFeverPus');
  if (s.rapidSpread) flags.push('rapidSpread');
  if (s.eye) flags.push('eye');
  if (c.pregnant && ((c.prescriptions || []).length > 0 || s.rxQuestion)) flags.push('pregnancyRx');
  if ((passport.adaptCycles || 0) >= 2 && progress?.status === 'stalled') flags.push('noImprovement');
  if (c.hormonalSigns && ['acne', 'marks'].includes(c.main)) flags.push('hormonal');
  return flags.map((id) => ({ id, text: RED_FLAG_TEXT[id] }));
}

// ---------- Progress engine (each user against their own baseline) ----------

export const ON_TRACK_THRESHOLD = -0.2; // ≥20% fewer weighted lesions vs baseline
export const MIN_WEEKS_FOR_VERDICT = 4;
const score = (c) => inflammatory(c) * 2 + (c.comedone || 0) + (c.nodule || 0) * 5;

export function computeProgress(scans = [], zone = 'face') {
  const s = scans.filter((x) => (x.zone || 'face') === zone).sort((a, b) => new Date(a.date) - new Date(b.date));
  if (s.length < 2) return { status: 'baseline', weeks: 0, scans: s.length };
  const base = s[0];
  const latest = s[s.length - 1];
  const weeks = weeksBetween(base.date, latest.date);
  const b = score(base.counts);
  const l = score(latest.counts);
  const change = b === 0 ? (l === 0 ? 0 : 1) : (l - b) / b;
  const markChange = (latest.counts.mark || 0) - (base.counts.mark || 0);
  const rednessDelta = base.redness != null && latest.redness != null ? +(latest.redness - base.redness).toFixed(1) : null;
  let status;
  if (b === 0 && l === 0) status = 'clear';
  else if (change <= ON_TRACK_THRESHOLD) status = 'on_track';
  else if (weeks < MIN_WEEKS_FOR_VERDICT) status = 'early';
  else status = 'stalled';
  return { status, weeks: +weeks.toFixed(1), change: +change.toFixed(2), markChange, rednessDelta, base, latest, scans: s.length };
}

// ---------- Severity level 0–3 ----------

export function currentCounts(passport) {
  const scans = passport.scans || [];
  if (scans.length) return scans[scans.length - 1].counts;
  return estimatedCounts(passport.selfEstimate);
}

export function assess(passport, now = Date.now()) {
  if (isCare(passport)) return assessCare(passport, now);
  const progress = computeProgress(passport.scans);
  const counts = currentCounts(passport);
  const grade = acneGrade(counts);
  const flags = redFlags(passport, progress);
  const c = passport.concerns || {};
  const s = passport.safety || {};
  const reasons = [];
  let level;

  if (grade === 0) {
    level = counts.mark > 0 ? 1 : 0;
    reasons.push(counts.mark > 0 ? 'No active spots; post-acne marks present.' : 'No active spots: a cosmetic goal.');
  } else if (grade <= 2) {
    level = 1;
    reasons.push(grade === 1 ? 'Almost clear: a few comedones or spots.' : 'Mild acne: mostly comedones, few inflamed spots.');
  } else if (grade <= 4) {
    level = 2;
    reasons.push(grade === 3 ? 'Moderate, inflammatory acne.' : 'Many inflamed spots: an expert check is recommended now.');
  } else {
    level = 3;
    reasons.push('Nodules or cysts need a dermatologist.');
  }

  const rx = c.prescriptions || [];
  if (rx.length && level < 2) {
    level = 2;
    reasons.push('You use a prescription treatment: this routine works as an adjunct to it.');
  }
  if (s.scarring) { level = 3; reasons.push('Scarring acne needs a dermatologist to prevent more scars.'); }
  if (s.oozing) { level = 3; reasons.push('Oozing or crusting can mean infection.'); }

  const plan = passport.plan;
  if (level === 2 && plan?.startDate && weeksBetween(plan.startDate, now) >= 8 && progress.status !== 'on_track' && progress.status !== 'clear') {
    level = 3;
    reasons.push('Moderate acne with no clear progress by week 8.');
  }

  if (flags.length) level = 3;
  return { level, grade, counts, reasons, redFlags: flags, progress, date: new Date(now).toISOString() };
}

// ---------- Routine decision tables ----------

const isRetinoidRx = (p) => (p.concerns?.prescriptions || []).some((r) => RETINOID_RX.includes(r));
const isDryOrSensitive = (p) => ['dry', 'sensitive'].includes(p.profile?.skinType);

export function initialPlan(passport, assessment, now = Date.now()) {
  if (isCare(passport)) return initialCarePlan(passport, assessment, now);
  const plan = {
    startDate: new Date(now).toISOString(),
    duo: 'none', saCleanser: false, melaB3: false, cicaplast: false, gentleOnly: false,
    lastAdded: null, lastAddedDate: null,
  };
  const log = [];
  const c = assessment.counts;
  if (assessment.level === 3) {
    plan.gentleOnly = true;
    plan.cicaplast = true;
    log.push({ change: 'Gentle care only', why: 'Your skin needs a dermatologist; the app gives no treatment routine.' });
  } else if (assessment.level >= 1 && acneTotal(c) > 0) {
    plan.duo = isDryOrSensitive(passport) || isRetinoidRx(passport) ? 'alternate' : 'nightly';
    plan.lastAdded = 'duoM';
    plan.lastAddedDate = plan.startDate;
    log.push({ change: `Start Effaclar Duo+M (${plan.duo === 'nightly' ? 'every evening' : 'every other evening'})`, why: 'One active at a time: unclogs pores, rebalances the microbiome, soothes.' });
  } else if (c.mark > 0) {
    plan.melaB3 = true;
    plan.lastAdded = 'melaB3';
    plan.lastAddedDate = plan.startDate;
    log.push({ change: 'Start Mela B3 Serum (mornings)', why: 'No active spots, so the focus is fading marks. Expect 8–12 weeks.' });
  } else {
    log.push({ change: 'Base routine: cleanse, hydrate, protect', why: 'A cosmetic goal: no active treatment needed.' });
  }
  return { plan, log: log.map((l) => ({ ...l, date: plan.startDate })) };
}

const step = (key, how, why) => ({ key, product: PRODUCTS[key], how, why });

export function buildRoutine(plan, passport) {
  if (isCare(passport)) return buildCareRoutine(plan, passport);
  const oily = ['oily', 'combination'].includes(passport.profile?.skinType);
  const gentle = isDryOrSensitive(passport); // dry or sensitive skin: gentle cleanser
  const am = [];
  const pm = [];
  const notes = [];

  const baseCleanser = plan.gentleOnly || gentle ? 'tolerianeCleanser' : 'effaclarGel';
  am.push(step(baseCleanser, 'Lukewarm water, 30 seconds, pat dry', 'Removes overnight sebum without stripping the barrier.'));
  if (plan.melaB3) am.push(step('melaB3', '2–3 drops on the whole face', 'Morning use, under sunscreen, to fade marks.'));
  const moist = plan.gentleOnly ? 'tolerianeMoist' : oily ? 'effaclarMat' : 'tolerianeMoist';
  am.push(step(moist, 'Thin layer', oily ? 'Morning sebum control: oiliness peaks during the day.' : 'Light morning hydration.'));
  am.push(step('anthelios', 'Two finger-lengths, reapply outdoors', 'In every pathway: UV darkens marks and worsens redness.'));

  pm.push(step(plan.gentleOnly ? 'tolerianeCleanser' : plan.saCleanser ? 'effaclarSA' : baseCleanser,
    'Remove sunscreen and make-up first', plan.saCleanser ? 'Step-up: salicylic acid helps unclog pores.' : 'Clean skin before evening care.'));
  if (!plan.gentleOnly && (plan.duo === 'nightly' || plan.duo === 'alternate')) {
    pm.push(step('duoM', plan.duo === 'nightly' ? 'Every evening, whole face' : 'Every other evening, whole face',
      'Evening is when renewal and repair peak: the right time for actives.'));
  }
  if (plan.cicaplast) {
    pm.push(step('cicaplast', 'Last step, on irritated areas', 'Repairs the barrier while actives are paused or reduced.'));
  } else if (!oily) {
    pm.push(step('tolerianeMoist', 'Last step', 'Water loss is higher at night: lipid-rich care works best now.'));
  }

  if (plan.duo === 'paused') notes.push('Effaclar Duo+M is paused while your skin calms down.');
  if ((passport.concerns?.prescriptions || []).length) {
    notes.push('Apply your prescription exactly as your doctor said. This routine supports it; don\'t add extra exfoliants.');
  }
  if (passport.concerns?.pregnant) notes.push('Pregnancy: no retinoids. Ask your doctor or pharmacist before any acne medication.');
  if (['IV', 'V', 'VI'].includes(passport.profile?.phototype)) notes.push('Darker skin tones mark more easily after spots: daily sunscreen matters most.');
  notes.push('The app adds one new active at a time and never stacks exfoliants with retinol at the start.');
  return { am, pm, weekly: [], notes };
}

// ---------- Adapt loop (every check-in, ~2 weeks) ----------

export const MIN_DAYS_BETWEEN_NEW_ACTIVES = 14;

/**
 * Applies one check-in to the passport. Returns the new plan, log entries, assessment and outcome.
 * Outcomes: refer | calm | step_up | add_marks | coach | on_track | wait
 */
export function adapt(passport, checkin, now = Date.now()) {
  if (isCare(passport)) return adaptCare(passport, checkin, now);
  const date = new Date(now).toISOString();
  const plan = { ...passport.plan };
  const log = [];
  let adaptCycles = passport.adaptCycles || 0;
  const assessment = assess(passport, now);
  const progress = assessment.progress;
  const canAddActive = !plan.lastAddedDate || daysBetween(plan.lastAddedDate, now) >= MIN_DAYS_BETWEEN_NEW_ACTIVES;

  if (assessment.level === 3) {
    Object.assign(plan, { gentleOnly: true, cicaplast: true, duo: 'none', saCleanser: false, melaB3: false });
    log.push({ change: 'Routine reduced to gentle care', why: 'A dermatologist should take over from here.' });
    return finish('refer');
  }

  const irritated = checkin.irritation || (checkin.stinging ?? 0) >= 6;
  if (irritated) {
    const paused = pauseNewest(plan);
    plan.cicaplast = true;
    log.push({ change: `${paused}; add Cicaplast Baume B5+ in the evening`, why: 'Irritation reported: calm the skin before moving on.' });
    return finish('calm');
  }

  let outcome = 'wait';
  if (plan.cicaplast && !plan.gentleOnly && (checkin.stinging ?? 0) <= 2) {
    plan.cicaplast = false;
    if (plan.duo === 'paused') plan.duo = 'alternate';
    log.push({ change: 'Stop Cicaplast; resume Duo+M every other evening', why: 'Skin is calm again.' });
    outcome = 'on_track';
  }

  if (progress.status === 'stalled') {
    if ((checkin.adherence ?? 7) < 4) {
      log.push({ change: 'No change to products', why: 'Routine used fewer than 4 days a week: consistency first, then we judge results.' });
      return finish('coach');
    }
    adaptCycles += 1;
    if (plan.duo === 'alternate') {
      plan.duo = 'nightly';
      log.push({ change: 'Effaclar Duo+M every evening', why: `No clear progress after ${progress.weeks} weeks (adaptation ${adaptCycles} of 2).` });
    } else if (!plan.saCleanser && !isRetinoidRx(passport) && passport.profile?.skinType !== 'sensitive' && canAddActive) {
      plan.saCleanser = true;
      plan.lastAdded = 'saCleanser';
      plan.lastAddedDate = date;
      log.push({ change: 'Switch evening cleanser to salicylic acid', why: `No clear progress after ${progress.weeks} weeks (adaptation ${adaptCycles} of 2).` });
    } else {
      log.push({ change: 'No further cosmetic step-up', why: 'An expert check is the next step if this cycle doesn\'t help.' });
    }
    return finish('step_up');
  }

  if ((progress.status === 'on_track' || progress.status === 'clear') && assessment.counts.mark > 0 && !plan.melaB3 && canAddActive) {
    plan.melaB3 = true;
    plan.lastAdded = 'melaB3';
    plan.lastAddedDate = date;
    log.push({ change: 'Add Mela B3 Serum in the morning', why: 'Spots are improving: now fade the marks they left.' });
    return finish('add_marks');
  }

  if (progress.status === 'on_track' || progress.status === 'clear') outcome = 'on_track';
  return finish(outcome);

  function finish(outcome) {
    return { plan, log: log.map((l) => ({ ...l, date })), adaptCycles, assessment, outcome };
  }
}

function pauseNewest(plan) {
  if (plan.lastAdded === 'saCleanser' && plan.saCleanser) {
    plan.saCleanser = false;
    return 'Pause the salicylic-acid cleanser';
  }
  if (plan.lastAdded === 'melaB3' && plan.melaB3) {
    plan.melaB3 = false;
    return 'Pause Mela B3';
  }
  if (plan.duo === 'nightly') { plan.duo = 'alternate'; return 'Reduce Duo+M to every other evening'; }
  if (plan.duo === 'alternate') { plan.duo = 'paused'; return 'Pause Duo+M'; }
  return 'Keep the routine minimal';
}

export const OUTCOME_TEXT = {
  refer: 'Please see a dermatologist. Your routine is now gentle care only.',
  calm: 'We are calming your skin first. No new actives this cycle.',
  step_up: 'Progress has stalled, so the routine steps up one notch.',
  add_marks: 'Spots are improving. Next step: fading the marks.',
  coach: 'Use the routine at least 4–5 days a week, then we can judge results.',
  on_track: 'On track. Keep going: same routine.',
  wait: 'Too early to judge. Keep going and scan again in 2 weeks.',
};
