// Rule layer for the non-acne pathways from the brief: very dry / atopic-prone skin, redness-prone
// skin, an irritated or damaged barrier, and a flaky, itchy scalp.
// Pure functions only, like rules.js. Safety-critical: every "refer when" from the brief is a fixed rule.
//
// Progress is tracked on one self-reported symptom per pathway (0–10), each user against their own
// start. The phone measures redness on face photos as extra information; it never decides alone.

import { PRODUCTS } from './content.js';
import { emptyCounts, acneTotal, redFlags, weeksBetween } from './rules.js';

export const CARE_PATHWAYS = ['dry', 'redness', 'barrier', 'scalp'];
export const isCare = (p) => CARE_PATHWAYS.includes(p?.concerns?.main);

/** The symptom each pathway tracks, as the user sees it. */
export const SYMPTOM = {
  dry: { label: 'Itch', question: 'How itchy is your skin on a typical day?' },
  redness: { label: 'Redness', question: 'How red is your skin on a typical day?' },
  barrier: { label: 'Stinging', question: 'How much does your skin sting or burn?' },
  scalp: { label: 'Flaking and itch', question: 'How flaky or itchy is your scalp?' },
};

// Weeks before "no change" counts as stalled. The brief: dry skin should respond within 2 weeks.
export const VERDICT_WEEKS = { dry: 2, redness: 4, barrier: 2, scalp: 4 };
// Adaptations before referral. Dry skin: one (the brief refers after no response in 2 weeks).
export const MAX_ADAPTATIONS = { dry: 1, redness: 2, barrier: 2, scalp: 2 };
// Improvement on a 0–10 self-report: at least 2 points, or 30% if that is more.
const improved = (b, l) => l <= b - Math.max(2, Math.round(b * 0.3));
// Spots on a redness-prone face can mean inflammatory rosacea (papules, pustules): a doctor should check.
export const ROSACEA_BUMPS = 3;

export function careProgress(passport) {
  const path = passport.concerns?.main;
  const log = [...(passport.careLog || [])].sort((a, b) => new Date(a.date) - new Date(b.date));
  if (log.length < 2) return { status: 'baseline', weeks: 0, entries: log.length, latest: log[0] || null };
  const base = log[0];
  const latest = log[log.length - 1];
  const weeks = weeksBetween(base.date, latest.date);
  const change = +((latest.score - base.score) / Math.max(base.score, 1)).toFixed(2);
  let status;
  if (latest.score <= 1) status = 'clear';
  else if (improved(base.score, latest.score)) status = 'on_track';
  else if (weeks < (VERDICT_WEEKS[path] || 4)) status = 'early';
  else status = 'stalled';
  return { status, weeks: +weeks.toFixed(1), change, base, latest, entries: log.length };
}

// Spots found on the latest photo; a photo taken before a doctor's check doesn't re-trigger the referral.
const latestCounts = (p) => {
  const last = p.scans?.[p.scans.length - 1];
  const checked = p.care?.doctorChecked;
  return last && (!checked || new Date(last.date) > new Date(checked)) ? last.counts : emptyCounts();
};

export function assessCare(passport, now = Date.now()) {
  const path = passport.concerns.main;
  const care = passport.care || {};
  const s = passport.safety || {};
  const progress = careProgress(passport);
  const flags = redFlags(passport, progress).filter((f) => f.id !== 'noImprovement'); // own rule below
  const counts = latestCounts(passport);
  const score = progress.latest?.score ?? care.symptom ?? 0;
  const reasons = [];
  let level = 1;
  let refer = false;
  const toDoctor = (why) => { refer = true; reasons.push(why); };

  if (path === 'dry') {
    reasons.push('Very dry, atopic-prone skin: daily lipid care and soap-free cleansing.');
    if (score >= 7 || ['3-4', '5+'].includes(care.sleep) || care.extent === 'several') {
      level = 2;
      reasons.push('Strong itch, disturbed sleep or several areas: track closely; an expert check is offered.');
    }
    if (care.extent === 'widespread') toDoctor('A widespread flare needs a doctor (dermatologist or GP).');
    if (care.sleep === '5+') toDoctor('Itch that wakes you most nights needs a doctor.');
  } else if (path === 'redness') {
    reasons.push('Redness-prone, sensitive skin: soothe, protect and avoid triggers.');
    if (score >= 7 || ['4-6', 'daily'].includes(care.flushDays) || (care.stinging || 0) >= 6) {
      level = 2;
      reasons.push('Frequent sudden redness or strong redness: track closely; an expert check is offered.');
    }
    // Any spot type counts: on red skin the photo can't reliably tell red bumps from blackheads.
    if (care.bumps || acneTotal(counts) >= ROSACEA_BUMPS) {
      toDoctor('Red bumps or pus spots together with redness can be inflammatory rosacea: a dermatologist should check.');
    }
    if (care.noseThick) toDoctor('Thickening skin on the nose needs a dermatologist.');
  } else if (path === 'barrier') {
    reasons.push('Irritated or damaged barrier: pause irritants, repair and soothe.');
    if (score >= 6) { level = 2; reasons.push('Strong stinging: gentle care only until it settles.'); }
    if (care.wounds) toDoctor('Open wounds or burns need a doctor.');
    if ((care.cause || []).includes('medication')) {
      level = Math.max(level, 2);
      reasons.push('Irritation from a prescribed treatment: tell the doctor who prescribed it before changing it.');
    }
  } else if (path === 'scalp') {
    reasons.push('Flaky, itchy scalp: anti-dandruff care a few times a week.');
    if (score >= 7) { level = 2; reasons.push('Strong flaking or itch: track closely; an expert check is offered.'); }
    if (care.hairLoss) toDoctor('Patchy hair loss needs a dermatologist.');
    if (care.plaques) toDoctor('Thick red plaques, or a rash spreading past the hairline, need a dermatologist.');
  }

  // No improvement after the allowed adaptations, judged on a check-in made after the last change.
  const lastChange = passport.plan?.lastAdaptDate;
  if (progress.status === 'stalled' && (passport.adaptCycles || 0) >= (MAX_ADAPTATIONS[path] || 2)
      && lastChange && new Date(progress.latest.date) > new Date(lastChange)) {
    toDoctor(path === 'dry'
      ? 'No response to the routine and one adjustment: time for a dermatologist.'
      : 'No improvement after two routine adjustments: time for a dermatologist.');
  }
  if ((counts.nodule || 0) > 0 || care.lumps) toDoctor('Deep, painful lumps need a dermatologist.');
  if (s.oozing) toDoctor('Oozing, crusting or yellow scabs can mean infection: see a doctor.');
  if ((passport.concerns?.prescriptions || []).length && level < 2) {
    level = 2;
    reasons.push('You use a prescription treatment: this routine works alongside it.');
  }
  if (refer || flags.length) level = 3;
  return { level, grade: null, counts, reasons, redFlags: flags, progress, pathway: path, score, date: new Date(now).toISOString() };
}

// ---------- Plan and routine ----------

const FIRST_STEP = {
  dry: ['Start Lipikar: Syndet AP+ to cleanse, Baume AP+M twice a day', 'Dry, atopic-prone skin needs lipids back every day, even between flares.'],
  redness: ['Start Toleriane Rosaliac AR, morning and evening', 'Soothes reactive skin and visibly tones down redness. Minimal, fragrance-free routine.'],
  barrier: ['Pause exfoliants and actives; Cicaplast Baume B5+ every evening', 'Damaged skin repairs best when irritants stop and the barrier is protected.'],
  scalp: ['Kerium DS shampoo 2–3 times a week', 'Salicylic acid and LHA lift flakes; niacinamide soothes the itch.'],
};

export function initialCarePlan(passport, assessment, now = Date.now()) {
  const path = passport.concerns.main;
  const plan = {
    pathway: path, startDate: new Date(now).toISOString(), intensity: 1,
    cicaplast: false, gentleOnly: assessment.level === 3, maintenance: false,
    lastAdded: null, lastAddedDate: null,
  };
  const log = assessment.level === 3
    ? [{ change: 'Gentle care only', why: 'Your skin needs a doctor; the app gives no treatment routine.' }]
    : [{ change: FIRST_STEP[path][0], why: FIRST_STEP[path][1] }];
  return { plan, log: log.map((l) => ({ ...l, date: plan.startDate })) };
}

const step = (key, how, why) => ({ key, product: PRODUCTS[key], how, why });
const SPF = step('anthelios', 'Two finger-lengths on face and neck, reapply outdoors', 'In every pathway: UV worsens redness, marks and barrier damage.');

export function buildCareRoutine(plan, passport) {
  const path = plan.pathway || passport.concerns.main;
  const am = [], pm = [], weekly = [], notes = [];
  const strong = plan.intensity >= 2;

  if (plan.gentleOnly) {
    if (path === 'scalp') {
      notes.push('Pause Kerium DS until a doctor has seen your scalp. Wash with a mild shampoo and lukewarm water.');
    } else {
      am.push(step('tolerianeCleanser', 'Or just lukewarm water', 'Gentle cleansing only until a doctor has seen your skin.'), SPF);
      pm.push(step('tolerianeCleanser', 'Lukewarm water, pat dry', 'No scrubbing, no actives.'), step('cicaplast', 'Thin layer on irritated areas', 'Protects the skin barrier.'));
    }
    return { am, pm, weekly, notes };
  }

  if (path === 'dry') {
    am.push(step('lipikarBaume', 'Face and body, on slightly damp skin', 'Shea butter and niacinamide replace missing lipids; Microresyl helps limit S. aureus overgrowth.'), SPF);
    pm.push(step('lipikarSyndet', 'Short, lukewarm shower; pat dry', 'Soap-free cleansing that doesn\'t strip lipids.'),
      step('lipikarBaume', 'Within 3 minutes of the shower, face and body', 'Locks in water while skin is still damp.'));
    if (strong || plan.cicaplast) pm.push(step('cicaplast', 'On cracked or very rough patches', 'Extra repair where the skin is broken or rough.'));
    notes.push('Short lukewarm showers, soft cotton clothes, no fragrance. Keep using the balm on good days too: it helps prevent the next flare.');
  } else if (path === 'redness') {
    am.push(step('tolerianeCleanser', 'Or just lukewarm water', 'Minimal, fragrance-free cleansing.'),
      step('rosaliac', 'Thin layer on red areas', 'Soothes reactive skin; green pigments visibly neutralise redness.'), SPF);
    pm.push(step('tolerianeCleanser', 'Lukewarm water, no rubbing', 'Heat and rubbing can make your face suddenly go red.'),
      strong ? step('rosaliac', 'Thin layer on red areas', 'Step-up: soothing care morning and evening.')
        : step('tolerianeMoist', 'Last step', 'Light, non-comedogenic hydration supports the barrier.'));
    if (plan.cicaplast) pm.push(step('cicaplast', 'On stinging areas only', 'Calms irritation.'));
    notes.push('Common triggers: heat, sun, alcohol, spicy food, hot drinks and harsh products. Notice what makes your face suddenly go red, and avoid it.');
    notes.push('No scrubs, strong acids or fragranced products while your skin is reactive.');
  } else if (path === 'barrier') {
    am.push(step('tolerianeCleanser', 'Or just lukewarm water', 'Clean without stripping.'),
      strong ? step('cicaplast', 'Thin layer', 'Step-up: repair care morning and evening.') : step('tolerianeMoist', 'Thin layer', 'Light hydration for the day.'), SPF);
    pm.push(step('tolerianeCleanser', 'Lukewarm water, pat dry', 'No scrubbing.'),
      step('cicaplast', 'Last step, a generous layer', '5% panthenol and madecassoside support repair overnight.'));
    notes.push((passport.concerns?.prescriptions || []).length
      ? 'Don\'t stop a prescribed treatment on your own: ask the doctor who prescribed it.'
      : 'Pause retinol, acids, scrubs and peels until your skin feels calm again.');
    notes.push('When your skin is calm, bring back your usual products one at a time, one every 2 weeks.');
  } else if (path === 'scalp') {
    weekly.push(step('keriumDS',
      plan.maintenance ? 'Once a week' : strong ? 'Every other wash, up to 4 times a week' : '2–3 times a week',
      'Massage into wet scalp, leave 2–3 minutes, rinse well. Use your usual mild shampoo on other days.'));
    notes.push('Don\'t scratch, and avoid very hot water and a hot hair dryer on the scalp.');
    if (plan.maintenance) notes.push('Flakes are under control: once a week keeps them away.');
  }
  return { am, pm, weekly, notes };
}

// ---------- Adapt loop (every check-in, ~2 weeks) ----------

const STEP_UP = {
  dry: ['Add Cicaplast Baume B5+ on rough or cracked patches', 'No clear change in itch yet.'],
  redness: ['Toleriane Rosaliac AR morning and evening', 'Redness hasn\'t settled yet.'],
  barrier: ['Cicaplast Baume B5+ morning and evening', 'Stinging hasn\'t settled yet.'],
  scalp: ['Kerium DS more often: every other wash', 'Flaking and itch haven\'t settled yet.'],
};

/** The check-in's symptom score must already be in passport.careLog. */
export function adaptCare(passport, checkin, now = Date.now()) {
  const path = passport.concerns.main;
  const date = new Date(now).toISOString();
  const plan = { ...passport.plan };
  const log = [];
  let adaptCycles = passport.adaptCycles || 0;
  let assessment = assessCare(passport, now);
  const progress = assessment.progress;
  const finish = (outcome) => ({ plan, log: log.map((l) => ({ ...l, date })), adaptCycles, assessment, outcome });

  if (assessment.level === 3) {
    Object.assign(plan, { gentleOnly: true, intensity: 1, maintenance: false });
    log.push({ change: 'Routine reduced to gentle care', why: 'A doctor should take over from here.' });
    return finish('refer');
  }

  if (path !== 'barrier' && (checkin.irritation || (checkin.stinging ?? 0) >= 6)) {
    plan.cicaplast = true;
    log.push({ change: 'Add Cicaplast Baume B5+ on irritated areas', why: 'Irritation reported: calm the skin first.' });
    return finish('calm');
  }

  if (progress.status === 'stalled') {
    if ((checkin.adherence ?? 7) < 4) {
      log.push({ change: 'No change to products', why: 'Routine used fewer than 4 days a week: consistency first, then we judge results.' });
      return finish('coach');
    }
    adaptCycles += 1;
    plan.lastAdaptDate = date;
    if (plan.intensity < 2) {
      plan.intensity = 2;
      log.push({ change: STEP_UP[path][0], why: `${STEP_UP[path][1]} (adaptation ${adaptCycles} of ${MAX_ADAPTATIONS[path]})` });
    } else {
      log.push({ change: 'No further cosmetic step-up', why: 'An expert check is the next step if this cycle doesn\'t help.' });
    }
    return finish('step_up');
  }

  if (progress.status === 'on_track' || progress.status === 'clear') {
    if (plan.cicaplast && (checkin.stinging ?? 0) <= 2 && path !== 'dry') {
      plan.cicaplast = false;
      log.push({ change: 'Stop the extra Cicaplast', why: 'Skin is calm again.' });
    }
    if (path === 'scalp' && progress.status === 'clear' && !plan.maintenance) {
      plan.maintenance = true;
      plan.intensity = 1;
      log.push({ change: 'Kerium DS once a week', why: 'Flakes are under control: switch to maintenance.' });
    }
    if (path === 'barrier' && progress.status === 'clear' && !plan.reintroduce) {
      plan.reintroduce = true;
      log.push({ change: 'Barrier calm: bring back one usual product', why: 'Reintroduce one product every 2 weeks, and stop if stinging returns.' });
    }
    return finish('on_track');
  }
  return finish('wait');
}

