import { PRODUCTS, CONCERNS, PRESCRIPTIONS, LESION_TYPES, LEVELS, PATHWAYS, ACTIVES } from './content.js';
import {
  assess, initialPlan, buildRoutine, adapt, computeProgress, countLesions, inflammatory, acneGrade,
  daysBetween, OUTCOME_TEXT,
} from './rules.js';
import { analyseImage } from './analysis.js';
import { detectLesions, detectorInfo, warmUp } from './detector.js';
import { productPicture, essentials } from './products.js';
import { isCare, SYMPTOM, ROSACEA_BUMPS } from './care.js';
import * as store from './store.js';

const $app = document.getElementById('app');
const $nav = document.getElementById('nav');
let P = store.load();

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (d) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const go = (route) => { location.hash = route; };
const persist = () => store.save(P);

const routes = {
  welcome, interview, result, home, scan, checkin, routine, passport, learn, refer, privacy,
};

function render() {
  const route = (location.hash.replace(/^#\/?/, '') || (P ? 'home' : 'welcome')).split('?')[0];
  const needsPassport = !['welcome', 'interview', 'learn', 'privacy'].includes(route);
  if (needsPassport && !P) return go('/welcome');
  const view = routes[route] || home;
  $nav.hidden = !P || route === 'interview' || route === 'welcome';
  $nav.querySelectorAll('a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#/${route}`));
  $app.innerHTML = '';
  view();
  window.scrollTo(0, 0);
  const demo = store.clockOffset();
  document.getElementById('clock').hidden = !demo;
  document.getElementById('clock').textContent = demo ? `Demo clock: +${demo} days` : '';
}
window.addEventListener('hashchange', render);

function html(strings) {
  const t = document.createElement('template');
  t.innerHTML = strings;
  $app.append(t.content);
}

// ---------------- Welcome ----------------

function welcome() {
  html(`
  <section class="hero">
    <div class="logo-mark" aria-hidden="true">◐</div>
    <h1>Skinova</h1>
    <p class="lede">Your skin passport: a short interview, a guided phone scan, a routine that adapts every two weeks, and a clear line to a dermatologist when you need one.</p>
    <ol class="loop">
      <li><b>Scan</b> lesions, redness and marks</li>
      <li><b>Plan</b> an AM/PM routine</li>
      <li><b>Adapt</b> every 2 weeks</li>
      <li><b>Escalate</b> to a dermatologist</li>
    </ol>
    <button class="btn primary" id="start">Start my skin interview</button>
    <button class="btn ghost" id="demo">Try a demo profile (6 weeks of data)</button>
    <p class="fine">Everything stays on your phone: no account, no cloud, no tracking. <a href="#/privacy">Privacy notice</a></p>
    <p class="fine">Concept prototype for L'Oréal Brandstorm 2027 around La Roche-Posay products. Not an official La Roche-Posay app, not a medical device, and never a diagnosis.</p>
  </section>`);
  document.getElementById('start').onclick = () => { P = null; go('/interview'); };
  document.getElementById('demo').onclick = () => { P = buildDemo(); persist(); go('/home'); };
}

// ---------------- Interview ----------------

let draft = null;
let stepIx = 0;

const radio = (name, opts, val) => opts.map(([v, l, d]) => `
  <label class="choice"><input type="radio" name="${name}" value="${v}" ${val === v ? 'checked' : ''} ${d ? 'disabled' : ''}><span>${l}</span></label>`).join('');
const check = (name, label, val, hint = '') => `
  <label class="choice"><input type="checkbox" name="${name}" ${val ? 'checked' : ''}><span>${label}${hint ? `<small>${hint}</small>` : ''}</span></label>`;
const slider = (name, label, val = 5) => `
  <label class="field">${label} <output>${val}</output>/10<input type="range" name="${name}" min="0" max="10" value="${val}"></label>`;
const wireSliders = () => document.querySelectorAll('#f input[type=range]').forEach((r) => {
  r.addEventListener('input', () => { r.previousElementSibling.value = r.value; });
});

// ---- Questions for the non-acne pathways (very dry, redness, irritated barrier, scalp) ----
const CARE_NOW = {
  dry: {
    body: (c) => `
      ${slider('symptom', SYMPTOM.dry.question, c.symptom ?? 5)}
      <fieldset><legend>Nights a week the itch wakes you</legend><div class="chips">${radio('sleep', [['0', 'None'], ['1-2', '1–2'], ['3-4', '3–4'], ['5+', '5 or more']], c.sleep)}</div></fieldset>
      <fieldset><legend>How much skin is affected?</legend>${radio('extent', [['small', 'A few small patches'], ['several', 'Several areas'], ['widespread', 'Large parts of my body']], c.extent)}</fieldset>`,
    read: (f, c) => {
      c.sleep = f.sleep?.value || ''; c.extent = f.extent?.value || '';
      return c.sleep && c.extent ? null : 'Please answer both questions about sleep and how much skin is affected.';
    },
    checks: [['extent_wide', 'The dryness now covers large parts of my body'], ['sleep_most', 'The itch wakes me most nights']],
  },
  redness: {
    body: (c) => `
      ${slider('symptom', SYMPTOM.redness.question, c.symptom ?? 5)}
      <fieldset><legend>How often does your face suddenly go red and feel hot? <small>(for example after heat, a hot drink, alcohol, spicy food, sun or stress)</small></legend><div class="chips">${radio('flushDays', [['0', 'Rarely or never'], ['1-3', '1–3 days a week'], ['4-6', '4–6 days a week'], ['daily', 'Every day']], c.flushDays)}</div></fieldset>
      ${slider('stinging', 'Stinging or burning', c.stinging ?? 0)}
      ${check('bumps', 'Red bumps or pus spots in the red areas', c.bumps)}
      ${check('noseThick', 'Skin on the nose getting thicker or bumpier', c.noseThick)}`,
    read: (f, c) => {
      c.flushDays = f.flushDays?.value || ''; c.stinging = +f.stinging.value; c.bumps = f.bumps.checked; c.noseThick = f.noseThick.checked;
      return c.flushDays ? null : 'Please say how often your face suddenly goes red and hot.';
    },
    checks: [['bumps', 'Red bumps or pus spots in the red areas'], ['noseThick', 'Skin on the nose getting thicker or bumpier']],
  },
  barrier: {
    body: (c) => `
      ${slider('symptom', SYMPTOM.barrier.question, c.symptom ?? 5)}
      <fieldset><legend>What do you think caused it? <small>(tick any)</small></legend>
        ${[['actives', 'Retinol, acids or scrubs'], ['medication', 'A prescribed treatment, e.g. for acne'], ['weather', 'Cold, wind or sun'], ['procedure', 'A peel, laser or salon treatment'], ['unsure', 'Not sure']]
          .map(([v, l]) => check(`cause_${v}`, l, (c.cause || []).includes(v))).join('')}
      </fieldset>
      ${check('wounds', 'Open wounds, burns or raw, weeping skin', c.wounds)}`,
    read: (f, c) => {
      c.cause = ['actives', 'medication', 'weather', 'procedure', 'unsure'].filter((v) => f[`cause_${v}`].checked);
      c.wounds = f.wounds.checked;
      return null;
    },
    checks: [['wounds', 'Open wounds, burns or raw, weeping skin']],
  },
  scalp: {
    body: (c) => `
      ${slider('symptom', SYMPTOM.scalp.question, c.symptom ?? 5)}
      ${check('hairLoss', 'Patches of hair loss', c.hairLoss)}
      ${check('plaques', 'Thick red patches, or a rash spreading past the hairline onto the face or neck', c.plaques)}`,
    read: (f, c) => { c.hairLoss = f.hairLoss.checked; c.plaques = f.plaques.checked; return null; },
    checks: [['hairLoss', 'Patches of hair loss'], ['plaques', 'Thick red patches, or a rash spreading past the hairline']],
  },
};
// Check-in answers that map back onto the passport's pathway answers.
const applyCareCheck = (care, name, on) => {
  if (name === 'extent_wide') { if (on) care.extent = 'widespread'; return; }
  if (name === 'sleep_most') { if (on) care.sleep = '5+'; return; }
  care[name] = on;
};

// "None of the above": ticking it clears the others; ticking any other clears it.
const SAFETY_KEYS = ['moleChange', 'painFeverPus', 'rapidSpread', 'eye', 'oozing'];
const RX_KEYS = () => PRESCRIPTIONS.map((r) => `rx_${r.id}`);
function wireNone(form, noneName, names) {
  const none = form.elements[noneName];
  const others = names.map((n) => form.elements[n]).filter(Boolean);
  none.addEventListener('change', () => { if (none.checked) others.forEach((o) => { o.checked = false; }); });
  others.forEach((o) => o.addEventListener('change', () => { if (o.checked) none.checked = false; }));
}
const anyTicked = (f, names) => names.some((n) => f[n]?.checked);

// Explicit consent (GDPR Art. 9(2)(a)) is collected BEFORE any health information is asked for.
// Under-16s need a parent or guardian (Art. 8: the strictest EU age is used for every country).
const AGES = [['under13', 'Under 13'], ['13-15', '13–15'], ['16-17', '16–17'], ['18-24', '18–24'], ['25-34', '25–34'], ['35+', '35+']];

function consentBlock(d) {
  return `
      <p>Skinova uses health information about your skin: photos, spots, treatments and, if you choose, pregnancy. EU law (GDPR) treats this as sensitive data, so we ask for your explicit consent first.</p>
      <ul class="bullets">
        <li><b>It all stays on this phone.</b> Nothing is sent to us or to anyone else: no account, no cloud, no analytics, no ads.</li>
        <li>Photos are analysed on the phone and then discarded, unless you choose to keep them.</li>
        <li>You can see, export or delete everything at any time. Deleting also withdraws your consent.</li>
        <li>An AI model may count spots on your photos and show you the result, which you can correct. It never gives a final diagnosis.</li>
      </ul>
      <p><a href="#/privacy" target="_blank" rel="noopener">Read the full privacy notice</a></p>
      <fieldset><legend>Your age</legend><div class="chips">${radio('ageRange', AGES, d.profile.ageRange)}</div></fieldset>
      ${check('consentHealth', 'I explicitly consent to Skinova processing my skin and health information on this phone to build my skin passport and routine.', d.consent?.healthData)}
      <div id="guardianWrap" ${d.profile.ageRange === '13-15' ? '' : 'hidden'}>${check('consentGuardian', 'I am under 16 and my parent or guardian has read this and agrees.', d.consent?.guardian, 'Needed because you are 13–15.')}</div>
      ${check('keepPhotos', 'Also keep my scan photos on this phone to compare later.', d.settings.keepPhotos, 'Optional. Off by default. You can change this any time.')}`;
}

// The parent/guardian question only appears for ages 13–15 (GDPR Art. 8).
function wireGuardian() {
  const wrap = document.getElementById('guardianWrap');
  document.querySelectorAll('input[name=ageRange]').forEach((r) => r.addEventListener('change', () => {
    const minor = r.value === '13-15';
    wrap.hidden = !minor;
    if (!minor) wrap.querySelector('input').checked = false;
  }));
}

function readConsent(f, d) {
  d.profile.ageRange = f.ageRange?.value || '';
  if (!d.profile.ageRange) return 'Please choose your age.';
  if (d.profile.ageRange === 'under13') return 'Sorry, Skinova is only for people aged 13 and over.';
  if (!f.consentHealth.checked) return 'Skinova can\'t work without this consent. You can still read how it works in Learn.';
  const minor = d.profile.ageRange === '13-15';
  if (minor && !f.consentGuardian.checked) return 'If you are 13–15, a parent or guardian must agree first.';
  d.settings.keepPhotos = f.keepPhotos.checked;
  d.consent = store.consentRecord({ guardian: minor && f.consentGuardian.checked, keepPhotos: d.settings.keepPhotos });
  return null;
}

const STEPS = [
  {
    title: 'Privacy and consent',
    body: consentBlock,
    mount: () => wireGuardian(),
    read: readConsent,
  },
  {
    title: 'About you',
    body: (d) => `
      <fieldset><legend>Skin type</legend><div class="chips">${radio('skinType', [['oily', 'Oily'], ['combination', 'Combination'], ['normal', 'Normal'], ['dry', 'Dry'], ['sensitive', 'Sensitive']], d.profile.skinType)}</div></fieldset>
      <fieldset><legend>How does your skin react to sun? <small>(phototype, self-reported)</small></legend>${radio('phototype', [
        ['I', 'I · Always burns, never tans'], ['II', 'II · Burns easily, tans a little'], ['III', 'III · Sometimes burns, tans gradually'],
        ['IV', 'IV · Rarely burns, tans easily'], ['V', 'V · Very rarely burns, tans deeply'], ['VI', 'VI · Never burns'],
      ], d.profile.phototype)}</fieldset>
      <fieldset><legend>Your climate <small>(for UV and humidity)</small></legend><div class="chips">${radio('climate', [['temperate', 'Temperate'], ['hot-humid', 'Hot & humid'], ['hot-dry', 'Hot & dry'], ['cold', 'Cold']], d.profile.climate)}</div></fieldset>`,
    read: (f, d) => {
      d.profile.skinType = f.skinType?.value || '';
      d.profile.phototype = f.phototype?.value || '';
      d.profile.climate = f.climate?.value || '';
      return d.profile.skinType ? null : 'Please choose your skin type.';
    },
  },
  {
    title: 'Your main concern',
    body: (d) => `
      <fieldset><legend>What bothers you most?</legend>${radio('main', CONCERNS.map((c) => [c.id, c.live ? c.label : `${c.label} <em class="tag">coming soon</em>`, !c.live]), d.concerns.main)}</fieldset>
      <fieldset><legend>For how long?</legend><div class="chips">${radio('duration', [['<3m', 'Under 3 months'], ['3-12m', '3–12 months'], ['>1y', 'Over a year']], d.concerns.duration)}</div></fieldset>
      <fieldset><legend>What makes it worse? <small>(optional)</small></legend><div class="chips">
        ${['stress', 'periods', 'sport/sweat', 'face mask', 'sun', 'heat', 'cold/wind', 'alcohol/spicy food', 'new products'].map((t) => check(`trig_${t}`, t, d.concerns.triggers.includes(t))).join('')}
      </div></fieldset>`,
    read: (f, d) => {
      d.concerns.main = f.main?.value || 'acne';
      d.concerns.duration = f.duration?.value || '';
      d.concerns.triggers = ['stress', 'periods', 'sport/sweat', 'face mask', 'sun', 'heat', 'cold/wind', 'alcohol/spicy food', 'new products'].filter((t) => f[`trig_${t}`].checked);
      return null;
    },
  },
  {
    title: 'Your skin right now',
    mount: () => wireSliders(),
    body: (d) => isCare(d) ? `${CARE_NOW[d.concerns.main].body(d.care || {})}
      <p class="fine">${d.concerns.main === 'scalp' ? 'Your answers set your starting point; every check-in is compared with it.' : 'Your answers set your starting point. An optional photo in the next step measures redness and checks for spots.'}</p>` : `
      <fieldset><legend>Red or pus-filled spots on your face today</legend><div class="chips">${radio('redSpots', [['none', 'None'], ['few', '1–5'], ['several', '6–15'], ['many', '16+']], d.selfEstimate.redSpots)}</div></fieldset>
      <fieldset><legend>Blackheads or whiteheads</legend><div class="chips">${radio('comedones', [['none', 'None'], ['few', 'A few'], ['many', 'Many']], d.selfEstimate.comedones)}</div></fieldset>
      ${check('nodules', 'Deep, painful lumps under the skin', d.selfEstimate.nodules, 'nodules or cysts')}
      ${check('marks', 'Red or brown marks left by old spots', d.selfEstimate.marks)}
      ${check('scarring', 'Pitted or raised scars from acne', d.safety.scarring)}
      <p class="fine">An optional photo in the next step replaces these estimates with real counts.</p>`,
    read: (f, d) => {
      if (isCare(d)) {
        d.care = d.care || {};
        d.care.symptom = +f.symptom.value;
        return CARE_NOW[d.concerns.main].read(f, d.care);
      }
      d.selfEstimate.redSpots = f.redSpots?.value || 'none';
      d.selfEstimate.comedones = f.comedones?.value || 'none';
      d.selfEstimate.nodules = f.nodules.checked;
      d.selfEstimate.marks = f.marks.checked;
      d.safety.scarring = f.scarring.checked;
      return null;
    },
  },
  {
    // Optional: the interview works the same without it. A photo turns estimates into real counts.
    title: 'Photo check',
    optional: true,
    body: (d) => {
      if (d.concerns.main === 'scalp') {
        return '<p class="note">No photo needed. Scalp photos are hard to take the same way each time on a phone, so Skinova tracks your scalp with your answers instead.</p>';
      }
      const care = isCare(d);
      const intro = care
        ? '<p class="note"><b>Optional step.</b> A photo measures your redness, so later scans can show whether it goes down. It also checks for spots. You can skip it and scan later from the Scan tab.</p>'
        : '<p class="note"><b>Optional step.</b> A photo lets Skinova count your spots instead of using your estimates, so your starting level and routine are more accurate. You can skip it and scan later from the Scan tab.</p>';
      if (!d.pendingScan) return `${intro}${captureMarkup()}`;
      const c = d.pendingScan.counts;
      return `${intro}
        <div class="card"><div class="ok-pill">✓ Photo ${care ? 'analysed' : 'counted'}</div>
          <div class="kpis">${care ? `
            <div><small>Redness index</small><b>${d.pendingScan.redness ?? '–'}</b></div>
            <div><small>Inflamed spots</small><b>${inflammatory(c)}</b></div>
            <div><small>Deep lumps</small><b>${c.nodule}</b></div>` : `
            <div><small>Inflamed spots</small><b>${inflammatory(c)}</b></div>
            <div><small>Blackheads/whiteheads</small><b>${c.comedone}</b></div>
            <div><small>Marks</small><b>${c.mark}</b></div>`}
          </div>
          <p class="fine">${care ? 'This photo becomes your baseline for redness.' : 'These counts replace your estimates and become your baseline.'}${c.nodule ? ' Deep lumps were marked: the app will suggest a dermatologist.' : ''}</p>
          <button type="button" class="btn ghost" id="dropPhoto">Remove photo${care ? '' : ' and use my estimates'}</button>
        </div>`;
    },
    mount: (d) => {
      if (d.concerns.main === 'scalp') return;
      const drop = document.getElementById('dropPhoto');
      if (drop) { drop.onclick = () => { delete d.pendingScan; render(); }; return; }
      wireCapture((entry) => { d.pendingScan = entry; render(); }, { settings: d.settings, saveLabel: 'Use this result', skinType: d.profile.skinType, pathway: d.concerns.main });
    },
    read: () => null,
    nextLabel: (d) => (d.pendingScan || d.concerns.main === 'scalp' ? 'Next' : 'Skip this step'),
  },
  {
    title: 'Treatments and health',
    mount: () => wireNone(document.getElementById('f'), 'rx_none', RX_KEYS()),
    body: (d) => `
      <fieldset><legend>Do you currently use any of these? <small>(prescribed)</small></legend>
        ${PRESCRIPTIONS.map((r) => check(`rx_${r.id}`, r.label, d.concerns.prescriptions.includes(r.id))).join('')}
        ${check('rx_none', '<b>None of the above</b>', d.answers?.rxNone)}
      </fieldset>
      <label class="field">What have you tried before? <small>(optional)</small><input name="previous" maxlength="200" value="${esc(d.concerns.previous)}"></label>
      ${check('pregnant', 'I am pregnant or trying to conceive', d.concerns.pregnant, 'Optional. Used only to leave out ingredients to avoid in pregnancy.')}
      ${check('rxQuestion', 'I have questions about acne medication', d.safety.rxQuestion)}
      ${check('hormonalSigns', 'Irregular periods or unusual hair growth', d.concerns.hormonalSigns, 'other hormonal signs')}`,
    read: (f, d) => {
      d.concerns.prescriptions = PRESCRIPTIONS.filter((r) => f[`rx_${r.id}`].checked).map((r) => r.id);
      d.answers = { ...d.answers, rxNone: f.rx_none.checked };
      d.concerns.previous = f.previous.value.trim();
      d.concerns.pregnant = f.pregnant.checked;
      d.safety.rxQuestion = f.rxQuestion.checked;
      d.concerns.hormonalSigns = f.hormonalSigns.checked;
      return d.concerns.prescriptions.length || f.rx_none.checked ? null : 'Please tick the treatments you use, or "None of the above".';
    },
  },
  {
    title: 'Safety check',
    body: (d) => `<p>These questions are checked by fixed rules, not by AI. Tick anything that applies today, or <b>None of the above</b>.</p>${safetyChecks(d.safety)}${check('safety_none', '<b>None of the above</b>', d.answers?.safetyNone)}`,
    mount: () => wireNone(document.getElementById('f'), 'safety_none', SAFETY_KEYS),
    read: (f, d) => {
      readSafety(f, d.safety);
      d.answers = { ...d.answers, safetyNone: f.safety_none.checked };
      return anyTicked(f, SAFETY_KEYS) || f.safety_none.checked ? null : 'Please tick what applies today, or "None of the above".';
    },
  },
];

function safetyChecks(s) {
  return [
    ['moleChange', 'A mole or spot that is changing, asymmetric or bleeding'],
    ['painFeverPus', 'Pain, fever, or spots with a lot of pus'],
    ['rapidSpread', 'A rash or breakout spreading quickly'],
    ['eye', 'Sore, red or irritated eyes along with the skin problem'],
    ['oozing', 'Oozing, crusting or yellow scabs'],
  ].map(([k, l]) => check(k, l, s[k])).join('');
}
function readSafety(f, s) {
  SAFETY_KEYS.forEach((k) => { s[k] = f[k].checked; });
}

function interview() {
  if (!draft) { draft = store.newPassport(); stepIx = 0; }
  const s = STEPS[stepIx];
  html(`
  <section>
    <div class="progress-dots" aria-label="Step ${stepIx + 1} of ${STEPS.length}">${STEPS.map((_, i) => `<span class="${i <= stepIx ? 'on' : ''}"></span>`).join('')}</div>
    <h2>${s.title}${s.optional ? ' <em class="tag">optional</em>' : ''}</h2>
    <form id="f" novalidate>${s.body(draft)}<p class="error" id="err" role="alert"></p>
      <div class="row">${stepIx ? '<button type="button" class="btn ghost" id="back">Back</button>' : ''}
      <button class="btn primary" type="submit">${s.nextLabel?.(draft) || (stepIx === STEPS.length - 1 ? 'See my results' : 'Next')}</button></div>
    </form>
  </section>`);
  s.mount?.(draft);
  const f = document.getElementById('f');
  const back = document.getElementById('back');
  if (back) back.onclick = () => { s.read(f.elements, draft); stepIx--; render(); };
  f.onsubmit = (e) => {
    e.preventDefault();
    const err = s.read(f.elements, draft);
    if (err) { document.getElementById('err').textContent = err; return; }
    if (stepIx < STEPS.length - 1) { stepIx++; render(); return; }
    finishInterview();
  };
}

function finishInterview() {
  P = draft; draft = null; stepIx = 0;
  // The optional interview photo becomes the baseline scan, so the level uses real counts.
  if (P.pendingScan) P.scans.push(keepReportedNodules(P.pendingScan, P));
  delete P.pendingScan;
  if (isCare(P)) P.careLog = [{ date: new Date(store.now()).toISOString(), score: P.care.symptom ?? 5 }];
  const t = store.now();
  const a = assess(P, t);
  P.assessments.push(slimAssessment(a));
  const { plan, log } = initialPlan(P, a, t);
  P.plan = plan;
  P.routineLog.push(...log);
  if (a.level === 3) P.escalations.push({ date: a.date, reasons: [...a.reasons, ...a.redFlags.map((f) => f.text)] });
  persist();
  go('/result');
}

const slimAssessment = (a) => ({ date: a.date, level: a.level, grade: a.grade, reasons: a.reasons, redFlags: a.redFlags.map((f) => f.id), progress: a.progress.status });

// ---------------- Result ----------------

function levelBadge(level) {
  const L = LEVELS[level];
  return `<div class="level level-${level}"><span class="num">${level}</span><div><b>Level ${level} · ${L.name}</b><small>${L.does}</small></div></div>`;
}

function result() {
  const a = assess(P, store.now());
  if (a.level === 3) return refer();
  html(`
  <section>
    <h2>Your skin passport is ready</h2>
    ${levelBadge(a.level)}
    <ul class="bullets">${a.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
    ${a.level === 0 ? essentialsCard(P.profile.skinType, 'Suggested everyday care') : ''}
    ${a.level === 2 ? `<div class="note">An expert check is offered at this level. ${isCare(P) ? 'If there\'s no improvement after the routine adjustments' : 'If there\'s no progress by week 8'}, the app will refer you to a dermatologist.</div>` : ''}
    ${isCare(P) ? `
    <p class="note">Based on your answers${P.scans.length ? ' and your photo' : ''}. Every 2 weeks a short check-in compares your ${esc(SYMPTOM[P.concerns.main].label.toLowerCase())} with today, and the routine adapts.</p>
    <a class="btn primary" href="#/routine">See my routine</a>
    ${P.concerns.main !== 'scalp' && !P.scans.length ? '<a class="btn ghost" href="#/scan">Take a photo to track redness</a>' : ''}
    <a class="btn ghost" href="#/home">Go to my dashboard</a>` : P.scans.length ? `
    <p class="note">Based on your photo: your counts are saved as your baseline, and every later scan is measured against it.</p>
    <a class="btn primary" href="#/routine">See my routine</a>
    <a class="btn ghost" href="#/home">Go to my dashboard</a>` : `
    <p class="fine">Based on your estimates. A photo makes this more accurate.</p>
    <h3>Next: your baseline scan</h3>
    <p>The app compares you with yourself, not with anyone else. Your first scan becomes the baseline every later scan is measured against.</p>
    <a class="btn primary" href="#/scan">Take my baseline scan</a>
    <a class="btn ghost" href="#/routine">See my routine first</a>`}
  </section>`);
}

// ---------------- Refer ----------------

// Reasons that by themselves send someone to a doctor (the rest describe the spots).
const isReferReason = (r) => /dermatologist|doctor|infection|week 8/i.test(r);

// Gentle care with pictures, for while someone waits for a doctor.
function gentleCareCard() {
  const items = [
    ['tolerianeCleanser', 'Cleanse', 'Morning and evening', 'Fragrance-free and gentle: cleans without irritating.'],
    ['cicaplast', 'Soothe', 'On irritated areas', 'Calms and protects the skin barrier.'],
    ['anthelios', 'Protect', 'Every morning', 'SPF 50+: sun makes redness and marks worse.'],
  ];
  return `<div class="card essentials"><h3>Gentle care until your appointment</h3>
    <p class="fine">Nothing active or exfoliating until a doctor has seen your skin.</p>
    <ul>${items.map(([id, stepName, when, why]) => `
      <li>${productPicture(id)}<div><small>${stepName} · ${when}</small><b>${esc(PRODUCTS[id].name)}</b><p>${why}</p></div></li>`).join('')}
    </ul></div>`;
}

function refer() {
  const a = assess(P, store.now());
  html(`
  <section>
    <div class="alert"><h2>Please see a dermatologist</h2><p>This needs a doctor's eyes. The app won't suggest a treatment routine for it.</p></div>
    <h3>Why</h3>
    <ul class="bullets">${[...a.redFlags.map((f) => f.text), ...a.reasons.filter(isReferReason)].map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
    ${a.redFlags.length && !a.reasons.some(isReferReason) && a.reasons[0] ? `<p class="fine">Your skin otherwise: ${esc(a.reasons[0])} The app sends you to a doctor because of the warning sign above, not because of your spots.</p>` : ''}
    ${P.concerns.main === 'scalp' ? '<div class="note">Until your appointment, wash with a mild shampoo and lukewarm water, and pause Kerium DS.</div>' : gentleCareCard()}
    <h3>Good to know</h3>
    <ul class="bullets">
      <li>Don't squeeze, pick or scrub.</li>
      <li>Take your skin passport to the appointment: it shows your scans and what you have used.</li>
      <li>If you have a fever, severe pain or a spreading rash, seek care today.</li>
    </ul>
    <button class="btn primary" id="book">Connect me to a dermatologist</button>
    <p class="fine" id="bookmsg"></p>
    <a class="btn ghost" href="#/passport">Open my skin passport</a>
    <button class="btn ghost" id="resolved">My doctor has checked this</button>
  </section>`);
  document.getElementById('book').onclick = () => {
    document.getElementById('bookmsg').textContent = 'In the full product this books a tele-dermatology or in-pharmacy consultation and shares your passport with your consent.';
  };
  document.getElementById('resolved').onclick = () => {
    Object.keys(P.safety).forEach((k) => { if (k !== 'scarring') P.safety[k] = false; });
    P.adaptCycles = 0;
    if (isCare(P)) {
      // The doctor has seen what triggered the referral: clear those answers and start tracking afresh.
      const now = new Date(store.now()).toISOString();
      Object.assign(P.care, { bumps: false, noseThick: false, wounds: false, hairLoss: false, plaques: false, lumps: false, doctorChecked: now });
      if (P.care.extent === 'widespread') P.care.extent = 'several';
      if (P.care.sleep === '5+') P.care.sleep = '3-4';
      P.careLog = [{ date: now, score: P.careLog?.at(-1)?.score ?? P.care.symptom ?? 5 }];
    }
    P.escalations.push({ date: new Date(store.now()).toISOString(), reasons: ['Marked as checked by a doctor'] });
    const a2 = assess(P, store.now());
    if (a2.level < 3) {
      const { plan, log } = initialPlan(P, a2, store.now());
      P.plan = plan; P.routineLog.push(...log);
      P.assessments.push(slimAssessment(a2));
    }
    persist();
    if (a2.level < 3) go('/home'); else render();
  };
}

// ---------------- Home ----------------

function nextDue() {
  const dates = [P.createdAt, ...(isCare(P) ? [] : P.scans.map((s) => s.date)), ...P.checkins.map((c) => c.date)];
  const last = dates.sort().at(-1);
  return new Date(new Date(last).getTime() + 14 * 86400000);
}

function home() {
  const t = store.now();
  const a = assess(P, t);
  if (a.level === 3) return refer();
  const prog = a.progress;
  const care = isCare(P);
  const due = nextDue();
  const overdue = due.getTime() <= t;
  const statusText = {
    baseline: P.scans.length ? 'Baseline saved. Next scan in 2 weeks.' : 'No scan yet: take your baseline.',
    early: 'Too early to judge: keep going.',
    on_track: 'On track',
    stalled: 'Stalled',
    clear: 'Clear',
  }[prog.status];
  const week = P.plan ? Math.max(0, Math.floor(daysBetween(P.plan.startDate, t) / 7)) : 0;
  html(`
  <section>
    <p class="eyebrow">Week ${week} of your routine</p>
    <h2>Hello</h2>
    ${levelBadge(a.level)}
    ${care ? careDashboard(a) : `
    <div class="card">
      <div class="kpis">
        <div><small>Inflamed spots</small><b>${inflammatory(a.counts)}</b></div>
        <div><small>Blackheads/whiteheads</small><b>${a.counts.comedone}</b></div>
        <div><small>Marks</small><b>${a.counts.mark}</b></div>
      </div>
      <p class="status status-${prog.status}">${statusText}${prog.change != null && prog.status !== 'baseline' ? ` · ${prog.change > 0 ? '+' : ''}${Math.round(prog.change * 100)}% vs baseline` : ''}</p>
      ${P.scans.length >= 2 ? chart(P.scans) : ''}
    </div>`}
    <div class="card ${overdue ? 'due' : ''}">
      <b>${overdue ? 'Your 2-week check-in is due' : `Next check-in: ${fmtDate(due)}`}</b>
      ${care ? `
      <p>${P.concerns.main === 'scalp' ? 'Answer a few quick questions. The routine adapts to the result.' : 'Answer a few quick questions; a photo is optional and tracks redness.'}</p>
      <div class="row"><a class="btn primary" href="#/checkin">Check in</a>${P.concerns.main !== 'scalp' ? '<a class="btn ghost" href="#/scan">Photo</a>' : ''}</div>` : `
      <p>${P.scans.length ? 'Scan, then answer 6 quick questions. The routine adapts to the result.' : 'Start with your baseline scan.'}</p>
      <div class="row"><a class="btn primary" href="#/scan">Scan</a>${P.scans.length ? '<a class="btn ghost" href="#/checkin">Check in</a>' : ''}</div>`}
    </div>
    ${P.routineLog.length ? `<div class="card"><small class="eyebrow">Latest routine change</small><p><b>${esc(P.routineLog.at(-1).change)}</b><br>${esc(P.routineLog.at(-1).why)}</p><a href="#/routine">Open routine →</a></div>` : ''}
  </section>`);
  wireChart();
}

// Dashboard card for the non-acne pathways: the tracked symptom against the user's own start.
function careDashboard(a) {
  const sym = SYMPTOM[P.concerns.main];
  const prog = a.progress;
  const log = [...(P.careLog || [])].sort((x, y) => new Date(x.date) - new Date(y.date));
  const first = log[0]?.score, last = log.at(-1)?.score;
  const scansFace = P.scans.filter((x) => x.redness != null);
  const redNow = scansFace.at(-1)?.redness, redStart = scansFace[0]?.redness;
  const status = {
    baseline: 'Starting point saved. Check in again in 2 weeks.',
    early: 'Too early to judge: keep going.',
    on_track: 'Improving',
    stalled: 'No clear change yet',
    clear: 'Settled',
  }[prog.status];
  return `
    <div class="card">
      <div class="kpis">
        <div><small>${esc(sym.label)} now</small><b>${last ?? '–'}<span class="of">/10</span></b></div>
        <div><small>At the start</small><b>${first ?? '–'}<span class="of">/10</span></b></div>
        ${P.concerns.main !== 'scalp' ? `<div><small>Redness index</small><b>${redNow ?? '–'}</b></div>` : ''}
      </div>
      <p class="status status-${prog.status}">${status}</p>
      ${redNow != null && redStart != null && scansFace.length > 1 ? `<p class="fine">Redness on your photos: ${redStart} at the start, ${redNow} now (lower is calmer).</p>` : ''}
      ${log.length > 1 ? `<details><summary>History</summary><table><tr><th>Date</th><th>${esc(sym.label)} (0–10)</th></tr>
        ${log.map((l) => `<tr><td>${fmtDate(l.date)}</td><td>${l.score}</td></tr>`).join('')}</table></details>` : ''}
    </div>`;
}

// Progress chart: 2 series, one axis, legend + direct labels, crosshair tooltip, table view.
function chart(scans) {
  const s = computeProgress(scans).base ? scans.filter((x) => (x.zone || 'face') === 'face') : scans;
  const t0 = new Date(s[0].date);
  const pts = s.map((x) => ({ w: (new Date(x.date) - t0) / (7 * 86400000), inf: inflammatory(x.counts), com: x.counts.comedone, date: x.date }));
  const W = 320, H = 150, L = 28, R = 74, T = 10, B = 24;
  const maxW = Math.max(2, pts.at(-1).w);
  const maxY = Math.max(5, ...pts.map((p) => Math.max(p.inf, p.com)));
  const x = (w) => L + (w / maxW) * (W - L - R);
  const y = (v) => T + (1 - v / maxY) * (H - T - B);
  const line = (k) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.w).toFixed(1)},${y(p[k]).toFixed(1)}`).join('');
  const ticks = [0, Math.round(maxY / 2), maxY];
  const last = pts.at(-1);
  let ly1 = y(last.inf), ly2 = y(last.com);
  if (Math.abs(ly1 - ly2) < 14) { const m = (ly1 + ly2) / 2; ly1 = m + (ly1 >= ly2 ? 7 : -7); ly2 = m + (ly2 > ly1 ? 7 : -7); }
  window.__chartPts = pts.map((p) => ({ ...p, x: x(p.w), y1: y(p.inf), y2: y(p.com) }));
  return `
  <div class="chart" role="figure" aria-label="Lesion counts over time">
    <div class="legend"><span><i style="background:var(--s1)"></i>Inflamed spots</span><span><i style="background:var(--s2)"></i>Blackheads/whiteheads</span></div>
    <svg viewBox="0 0 ${W} ${H}" id="chartsvg">
      ${ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 3}" class="tick" text-anchor="end">${v}</text>`).join('')}
      ${pts.map((p) => `<text x="${x(p.w)}" y="${H - 6}" class="tick" text-anchor="middle">wk ${Math.round(p.w)}</text>`).join('')}
      <path d="${line('com')}" class="ln" stroke="var(--s2)"/>
      <path d="${line('inf')}" class="ln" stroke="var(--s1)"/>
      ${pts.map((p) => `<circle cx="${x(p.w)}" cy="${y(p.com)}" r="4" fill="var(--s2)" class="dot"/><circle cx="${x(p.w)}" cy="${y(p.inf)}" r="4" fill="var(--s1)" class="dot"/>`).join('')}
      <text x="${x(last.w) + 8}" y="${ly1 + 3}" class="dlabel">Inflamed ${last.inf}</text>
      <text x="${x(last.w) + 8}" y="${ly2 + 3}" class="dlabel">Comedones ${last.com}</text>
      <line id="xhair" y1="${T}" y2="${H - B}" class="xhair" visibility="hidden"/>
      <rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent" id="hit"/>
    </svg>
    <div class="tip" id="tip" hidden></div>
    <details><summary>Show as table</summary><table><tr><th>Date</th><th>Week</th><th>Inflamed</th><th>Comedones</th></tr>
      ${pts.map((p) => `<tr><td>${fmtDate(p.date)}</td><td>${p.w.toFixed(1)}</td><td>${p.inf}</td><td>${p.com}</td></tr>`).join('')}</table></details>
  </div>`;
}

function wireChart() {
  const svg = document.getElementById('chartsvg');
  if (!svg) return;
  const hit = document.getElementById('hit'), tip = document.getElementById('tip'), xh = document.getElementById('xhair');
  const move = (e) => {
    const r = svg.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * svg.viewBox.baseVal.width;
    const p = window.__chartPts.reduce((a, b) => (Math.abs(b.x - vx) < Math.abs(a.x - vx) ? b : a));
    xh.setAttribute('x1', p.x); xh.setAttribute('x2', p.x); xh.setAttribute('visibility', 'visible');
    tip.hidden = false;
    tip.innerHTML = `<b>${fmtDate(p.date)} · wk ${p.w.toFixed(0)}</b><br><i style="background:var(--s1)"></i>Inflamed ${p.inf}<br><i style="background:var(--s2)"></i>Comedones ${p.com}`;
    const px = (p.x / svg.viewBox.baseVal.width) * r.width;
    tip.style.left = `${Math.min(px + 10, r.width - 140)}px`;
  };
  hit.addEventListener('pointermove', move);
  hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', () => { tip.hidden = true; xh.setAttribute('visibility', 'hidden'); });
}

// ---------------- Scan ----------------

// Demo profiles (synthetic data) and passports made before consent existed must consent
// before the user's own photos or health answers are processed.
function consentGate(next) {
  if (P.consent?.healthData) return false;
  html(`
  <section>
    <h2>Before you use your own photos</h2>
    ${P.demo ? '<p class="note">You are in the demo profile. Its data is made up, but a photo you take now is real health information.</p>' : ''}
    <form id="f" novalidate>${consentBlock(P)}<p class="error" id="err" role="alert"></p>
      <button class="btn primary" type="submit">Continue</button></form>
  </section>`);
  wireGuardian();
  document.getElementById('f').onsubmit = (e) => {
    e.preventDefault();
    const err = readConsent(e.target.elements, P);
    if (err) { document.getElementById('err').textContent = err; return; }
    persist();
    render();
    if (next) next();
  };
  return true;
}

function scan() {
  if (consentGate()) return;
  if (P.concerns.main === 'scalp') {
    html(`
  <section>
    <h2>Scalp tracking</h2>
    <p class="note">Scalp photos are hard to take the same way each time on a phone, so Skinova tracks your scalp with a few questions instead.</p>
    <a class="btn primary" href="#/checkin">Check in now</a>
    <a class="btn ghost" href="#/routine">See my routine</a>
  </section>`);
    return;
  }
  html(`
  <section>
    <h2>${P.scans.length ? 'Progress scan' : 'Baseline scan'}</h2>
    <p>Same conditions every time, so your scans compare fairly.</p>
    ${captureMarkup()}
  </section>`);
  wireCapture(saveScan, { settings: P.settings, baselineRedness: P.scans[0]?.redness ?? null, skinType: P.profile.skinType, pathway: P.concerns.main });
}

// Shared by the Scan screen and the optional photo step of the interview.
const captureMarkup = () => `
    <ul class="checklist">
      <li>Face a window in daylight</li><li>Flash off</li><li>No make-up, clean skin</li><li>Phone at arm's length, face centred in the oval</li>
    </ul>
    <label class="btn primary file" id="takeLabel">Take photo<input type="file" accept="image/*" capture="user" id="file" hidden></label>
    <div id="stage"></div>`;

function wireCapture(onDone, opts) {
  document.getElementById('file').onchange = (e) => {
    if (!e.target.files[0]) return;
    document.getElementById('takeLabel').firstChild.textContent = 'Retake photo';
    handlePhoto(e.target.files[0], document.getElementById('stage'), onDone, opts);
    e.target.value = '';
  };
  warmUp();
}

async function handlePhoto(file, stage, onDone, opts = {}) {
  stage.innerHTML = '<p>Checking photo quality on your phone…</p>';
  const img = await loadImage(file);
  const scale = 480 / Math.max(img.width, img.height);
  const cw = Math.round(img.width * Math.min(1, scale)), ch = Math.round(img.height * Math.min(1, scale));
  const cv = document.createElement('canvas');
  cv.width = cw; cv.height = ch;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, cw, ch);
  const q = analyseImage(ctx.getImageData(0, 0, cw, ch));
  if (!q.ok) {
    stage.innerHTML = `<div class="alert soft"><b>Please retake the photo</b><ul>${q.issues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
      <small>Brightness ${q.brightness} · sharpness ${q.sharpness} · glare ${(q.clipped * 100).toFixed(1)}%</small></div>`;
    return;
  }
  // Higher-resolution copy for the detector and for reviewing small spots.
  const hs = Math.min(1, 1024 / Math.max(img.width, img.height));
  const hi = document.createElement('canvas');
  hi.width = Math.round(img.width * hs); hi.height = Math.round(img.height * hs);
  hi.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, hi.width, hi.height);
  let det = null, detError = null;
  if (await detectorInfo()) {
    stage.innerHTML = '<p class="busy">Photo OK. Counting spots on your phone…</p>';
    try { det = await detectLesions(hi); } catch (e) { detError = e.message; }
  }
  tagLesions(stage, hi, q, det, detError, onDone, opts);
}

function loadImage(file) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => { res(i); URL.revokeObjectURL(i.src); };
    i.onerror = rej;
    i.src = URL.createObjectURL(file);
  });
}

// Everyday essentials with pictures, for clear or almost-clear skin (no dermatologist needed).
function essentialsCard(skinType, title = 'Your everyday essentials') {
  return `<div class="card essentials"><h3>${title}</h3>
    <p class="fine">Simple La Roche-Posay care for your skin type. Cleanse, moisturise and protect is all healthy skin needs.</p>
    <ul>${essentials(skinType).map((e) => `
      <li>${productPicture(e.id)}<div><small>${e.step} · ${e.when}</small><b>${esc(e.product.name)}</b><p>${esc(e.why)}</p></div></li>`).join('')}
    </ul></div>`;
}

// Photo result for the redness-tracked pathways. The camera measures redness (CIELAB a*) and the acne
// model checks for spots; neither measures dryness, itch or the barrier, so the result says so.
const CARE_RESULT = {
  dry: 'Your photo tracks redness, which rises during flares. A phone camera can\'t measure dryness or itch: those come from your check-ins.',
  redness: 'Your redness is compared with your first photo at every scan. Lower is calmer.',
  barrier: 'Redness shows how irritated your skin is. It should go down as your skin repairs.',
};
function careAnalysis(path, c, q, red, det) {
  const bumps = inflammatory(c);
  const rosacea = path === 'redness' && bumps + (c.comedone || 0) >= ROSACEA_BUMPS;
  const title = red == null ? 'Redness measured: this is your starting point'
    : red <= -1 ? 'Redness is lower than at your first photo'
      : red >= 1 ? 'Redness is higher than at your first photo' : 'Redness is about the same as at your first photo';
  return `
      <p class="eyebrow">Your skin analysis</p>
      <h3>${title}</h3>
      <div class="kpis">
        <div><small>Redness index</small><b>${q.redness ?? '–'}</b></div>
        <div><small>vs first photo</small><b>${red == null ? '–' : `${red > 0 ? '+' : ''}${red}`}</b></div>
        <div><small>Spots found</small><b>${bumps + (c.comedone || 0)}</b></div>
      </div>
      ${rosacea ? '<p class="status status-stalled">Spots found in a red area. This can be inflammatory rosacea: the app will suggest a dermatologist.</p>' : ''}
      ${c.nodule ? `<p class="status status-stalled">Possible deep lumps found (${c.nodule}). The app will suggest seeing a dermatologist.</p>` : ''}
      <div class="note"><b>Suggestion, not a diagnosis.</b> ${CARE_RESULT[path]}</div>
      <p class="fine">Analysed on your phone in ${(det.ms / 1000).toFixed(1)} s. Light changes redness readings, so take each photo in the same place and light.</p>`;
}

// Plain-language result of the automatic analysis. Acne is the only condition the model is trained on,
// so it is the only one it ever names; everything is a suggestion and points to a doctor to confirm.
const ANALYSIS = [
  { title: 'Clear skin', advice: 'No signs of acne on this photo. Your skin looks healthy: keep it that way with the simple routine below.' },
  { title: 'A few blemishes', advice: 'A few spots now and then are completely normal. Gentle daily care keeps pores clear.' },
  { title: 'Signs of acne: mild', advice: 'This pattern is typical of mild acne. Your routine targets it. If it doesn\'t improve within 8 weeks, a dermatologist or pharmacist can confirm it.' },
  { title: 'Signs of acne: moderate', advice: 'This pattern is typical of acne with several inflamed spots (pimples). Your routine can help, but a dermatologist should confirm it and can add treatment if needed.' },
  { title: 'Signs of acne: many inflamed spots', advice: 'There are many inflamed spots. Please book a dermatologist to confirm it: prescription treatment often works best at this stage, and your routine can support it.' },
  { title: 'Deep lumps found: please see a dermatologist', advice: 'Deep, painful lumps can leave scars and need a doctor\'s assessment. Please book a dermatologist. Until then, use gentle care only.' },
];
const SKIN_LOOKS = { oily: 'oily-prone', combination: 'combination (oily T-zone)', normal: 'balanced', dry: 'dry-prone', sensitive: 'sensitive' };

function tagLesions(stage, photo, q, det, detError, onDone, opts = {}) {
  let type = 'papule';
  const markers = det ? det.markers.map((m) => ({ ...m })) : [];
  const edits = { removed: 0, added: 0, retyped: 0 };
  const typeButtons = `<div class="types" role="radiogroup">${LESION_TYPES.map((t) => `<button type="button" role="radio" data-t="${t.id}" aria-checked="${t.id === type}"><i style="background:${t.color}">${t.short}</i>${t.label}</button>`).join('')}</div>`;
  const editHelp = '<ul class="fine"><li>Tap empty skin to add a spot of the selected type.</li><li>Tap a spot to change it to the selected type.</li><li>Tap a spot that already has the selected type to remove it.</li></ul>';
  // With a model: the analysis is automatic and shown as a result; correcting it is optional.
  // Without one: fall back to counting by tapping.
  stage.innerHTML = det ? `
    <div class="card result-card" id="analysis"></div>
    <div class="canvas-wrap"><canvas id="tagcv"></canvas><div class="oval"></div></div>
    <details id="fix"><summary>Something looks wrong? Correct the spots (optional)</summary>${editHelp}${typeButtons}</details>
    <div class="counts" id="counts" hidden></div>
    <div class="row"><button type="button" class="btn primary" id="save">${opts.saveLabel || 'Save my result'}</button></div>`
    : `
    <div class="ok-pill">Photo quality OK · redness index ${q.redness ?? '–'}</div>
    <p class="note">${detError ? `Automatic analysis couldn't run (${esc(detError)}).` : 'Automatic analysis isn\'t switched on yet in this version.'} Tap each spot to count it.</p>
    ${editHelp}${typeButtons}
    <div class="canvas-wrap"><canvas id="tagcv"></canvas><div class="oval"></div></div>
    <div class="counts" id="counts"></div>
    <div class="row"><button type="button" class="btn primary" id="save">${opts.saveLabel || 'Save scan'}</button></div>`;
  const baselineRedness = opts.baselineRedness ?? null;
  const renderAnalysis = () => {
    const box = document.getElementById('analysis');
    if (!box) return;
    const c = countLesions(markers);
    const g = acneGrade(c);
    const red = q.redness != null && baselineRedness != null ? +(q.redness - baselineRedness).toFixed(1) : null;
    if (CARE_RESULT[opts.pathway]) { box.innerHTML = careAnalysis(opts.pathway, c, q, red, det); return; }
    box.innerHTML = `
      <p class="eyebrow">Your skin analysis</p>
      <h3>${ANALYSIS[g].title}</h3>
      <div class="kpis">
        <div><small>Inflamed spots (pimples)</small><b>${inflammatory(c)}</b></div>
        <div><small>Blackheads/whiteheads</small><b>${c.comedone}</b></div>
        <div><small>Deep lumps</small><b>${c.nodule}</b></div>
      </div>
      ${opts.skinType ? `<p>Skin looks: <b>${SKIN_LOOKS[opts.skinType] || esc(opts.skinType)}</b> <small>(from your answers; a phone camera can't measure oil or hydration)</small></p>` : ''}
      ${c.mark ? `<p>Post-acne marks: <b>${c.mark}</b>. They fade faster with daily sunscreen.</p>` : ''}
      ${red != null ? `<p>Redness: <b>${red > 0 ? '+' : ''}${red}</b> compared with your first scan.</p>` : ''}
      <div class="note"><b>${g <= 1 ? 'Good news.' : 'Suggestion, not a diagnosis.'}</b> ${ANALYSIS[g].advice}</div>
      ${g <= 1 ? essentialsCard(opts.skinType) : ''}
      <p class="fine">Analysed on your phone in ${(det.ms / 1000).toFixed(1)} s by an AI model trained on public acne photos; counts are usually within ±${det.meta.count?.mae != null ? Math.round(det.meta.count.mae) : '?'} spots. It only looks for acne${g <= 1 ? '' : '; for any other skin worry, see a doctor'}.</p>`;
  };
  const cv = document.getElementById('tagcv');
  cv.width = photo.width; cv.height = photo.height;
  const ctx = cv.getContext('2d');
  const k = cv.width / 480; // keep markers the same on-screen size at any resolution
  const draw = () => {
    ctx.drawImage(photo, 0, 0);
    for (const m of markers) {
      const t = LESION_TYPES.find((x) => x.id === m.type);
      const r = Math.max(9 * k, ((m.w || 0) * cv.width) / 2 + 3 * k);
      ctx.setLineDash(m.auto && !m.edited ? [4 * k, 3 * k] : []);
      ctx.beginPath(); ctx.arc(m.x * cv.width, m.y * cv.height, r, 0, Math.PI * 2);
      ctx.lineWidth = 3 * k; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.lineWidth = 2 * k; ctx.strokeStyle = t.color; ctx.stroke();
    }
    ctx.setLineDash([]);
    const c = countLesions(markers);
    document.getElementById('counts').innerHTML = LESION_TYPES.map((t) => `<span><i style="background:${t.color}"></i>${t.short} ${c[t.id]}</span>`).join('');
    renderAnalysis();
  };
  draw();
  stage.querySelectorAll('.types button').forEach((b) => {
    b.onclick = () => { type = b.dataset.t; stage.querySelectorAll('.types button').forEach((x) => x.setAttribute('aria-checked', x === b)); };
  });
  cv.addEventListener('pointerdown', (e) => {
    const r = cv.getBoundingClientRect();
    if (det && !document.getElementById('fix').open) return; // automatic result: view only unless correcting
    const mx = (e.clientX - r.left) / r.width, my = (e.clientY - r.top) / r.height;
    const near = markers.findIndex((m) => Math.hypot((m.x - mx) * r.width, (m.y - my) * r.height) < 16);
    if (near < 0) { markers.push({ x: mx, y: my, type }); edits.added++; }
    else if (markers[near].type !== type) { markers[near].type = type; markers[near].edited = true; edits.retyped++; }
    else { if (markers[near].auto) edits.removed++; else edits.added--; markers.splice(near, 1); }
    draw();
  });
  document.getElementById('save').onclick = () => {
    if (!det && markers.length === 0 && !window.confirm('You didn\'t mark any spots. Save this photo as clear skin?')) return;
    const entry = {
      id: String(Date.now()), date: new Date(store.now()).toISOString(), zone: 'face',
      quality: { brightness: q.brightness, sharpness: q.sharpness, clipped: q.clipped },
      redness: q.redness, counts: countLesions(markers),
      markers: markers.map(({ x, y, w, h, type: t, auto, score, edited }) => ({ x: +x.toFixed(4), y: +y.toFixed(4), w, h, type: t, auto, score, edited })),
      method: det ? 'model+user' : 'user-tagged',
    };
    // Feedback signal: how much the user corrected the model (future training labels, with consent).
    if (det) entry.model = { version: det.meta.version, detected: det.markers.length, ms: det.ms, ...edits };
    if (opts.settings?.keepPhotos) {
      const small = document.createElement('canvas');
      const s = 320 / Math.max(photo.width, photo.height);
      small.width = photo.width * s; small.height = photo.height * s;
      small.getContext('2d').drawImage(photo, 0, 0, small.width, small.height);
      entry.photo = small.toDataURL('image/jpeg', 0.6);
    }
    onDone(entry);
  };
}

// Safety: a photo must never erase deep, painful lumps the user reported in the interview
// (they can be hard to see on a photo). The first scan keeps at least one nodule, so the referral stands.
function keepReportedNodules(entry, p) {
  if (p.scans.length === 0 && p.selfEstimate?.nodules && !entry.counts.nodule) {
    entry.counts = { ...entry.counts, nodule: 1 };
    entry.reportedNodules = true;
  }
  return entry;
}

function saveScan(entry) {
  P.scans.push(keepReportedNodules(entry, P));
  const a = assess(P, store.now());
  P.assessments.push(slimAssessment(a));
  if (P.scans.length === 1 && a.level < 3) {
    // Baseline replaces the interview estimate: rebuild the starting plan from real counts.
    const { plan, log } = initialPlan(P, a, store.now());
    if (JSON.stringify({ ...plan, startDate: 0, lastAddedDate: 0 }) !== JSON.stringify({ ...P.plan, startDate: 0, lastAddedDate: 0 })) {
      P.plan = { ...plan, startDate: P.plan.startDate };
      P.routineLog.push(...log.map((l) => ({ ...l, why: `Baseline scan: ${l.why}` })));
    }
  }
  persist();
  go(a.level === 3 ? '/refer' : P.scans.length === 1 || isCare(P) ? '/home' : '/checkin');
}

// ---------------- Check-in ----------------

function checkin() {
  if (consentGate()) return;
  const path = P.concerns.main;
  const care = isCare(P);
  const careChecks = care ? CARE_NOW[path].checks : [];
  const lumps = path !== 'scalp';
  const noneOf = [...SAFETY_KEYS, ...(lumps ? ['nodules'] : []), ...careChecks.map(([k]) => k)];
  html(`
  <section>
    <h2>2-week check-in</h2>
    <form id="f">
      ${care ? slider('symptom', SYMPTOM[path].question, P.careLog?.at(-1)?.score ?? 5) : `
      <label class="field">Midday oiliness <output>5</output>/10<input type="range" name="oiliness" min="0" max="10" value="5"></label>`}
      ${path === 'barrier' ? '' : slider('stinging', 'Stinging or burning', 0)}
      ${care ? '' : '<label class="field">New spots this week<input type="number" name="newSpots" min="0" max="99" value="0" inputmode="numeric"></label>'}
      <label class="field">Days a week you used the routine <output>6</output>/7<input type="range" name="adherence" min="0" max="7" value="6"></label>
      ${slider('qol', `How much does your ${path === 'scalp' ? 'scalp' : 'skin'} bother you day to day?`, 3)}
      ${check('irritation', path === 'scalp' ? 'Stinging or redness after the shampoo' : 'Redness, peeling or tightness after products', false)}
      <h3>Safety check</h3>
      ${safetyChecks({})}
      ${careChecks.map(([k, l]) => check(k, l, false)).join('')}
      ${lumps ? check('nodules', 'New deep, painful lumps', false) : ''}
      ${check('safety_none', '<b>None of the above</b>', false)}
      <p class="error" id="err" role="alert"></p>
      <button class="btn primary" type="submit">Update my routine</button>
    </form>
    <div id="out"></div>
  </section>`);
  wireNone(document.getElementById('f'), 'safety_none', noneOf);
  wireSliders();
  document.getElementById('f').onsubmit = (e) => {
    e.preventDefault();
    const f = e.target.elements;
    if (!anyTicked(f, noneOf) && !f.safety_none.checked) { document.getElementById('err').textContent = 'Safety check: please tick what applies, or "None of the above".'; return; }
    const date = new Date(store.now()).toISOString();
    const c = {
      date,
      stinging: path === 'barrier' ? +f.symptom.value : +f.stinging.value,
      adherence: +f.adherence.value, qol: +f.qol.value, irritation: f.irritation.checked,
      ...(care ? { symptom: +f.symptom.value } : { oiliness: +f.oiliness.value, newSpots: +f.newSpots.value }),
    };
    readSafety(f, P.safety);
    if (care) {
      P.care = P.care || {};
      careChecks.forEach(([k]) => applyCareCheck(P.care, k, f[k].checked));
      if (f.nodules?.checked) P.care.lumps = true;
      P.careLog = [...(P.careLog || []), { date, score: c.symptom }];
    } else if (f.nodules.checked && P.scans.length) P.scans.at(-1).counts.nodule = Math.max(1, P.scans.at(-1).counts.nodule);
    const res = adapt(P, c, store.now());
    P.plan = res.plan;
    P.adaptCycles = res.adaptCycles;
    P.routineLog.push(...res.log);
    P.checkins.push({ ...c, outcome: res.outcome });
    P.assessments.push(slimAssessment(res.assessment));
    if (res.outcome === 'refer') P.escalations.push({ date: c.date, reasons: [...res.assessment.redFlags.map((x) => x.text), ...res.assessment.reasons] });
    persist();
    if (res.outcome === 'refer') return go('/refer');
    document.getElementById('f').remove();
    document.getElementById('out').innerHTML = `
      <div class="card"><b>${OUTCOME_TEXT[res.outcome]}</b>
      ${res.log.map((l) => `<p>→ <b>${esc(l.change)}</b><br><small>${esc(l.why)}</small></p>`).join('')}
      <div class="row"><a class="btn primary" href="#/routine">See my routine</a><a class="btn ghost" href="#/home">Home</a></div></div>`;
  };
}

// ---------------- Routine ----------------

function routine() {
  if (!P.plan) return go('/home');
  const r = buildRoutine(P.plan, P);
  const list = (items) => items.map((s, i) => `
    <li><span class="stepno">${i + 1}</span>${productPicture(s.key, 48)}<div><b>${esc(s.product.name)}</b><small>${esc(s.how)}</small><p>${esc(s.why)}</p></div></li>`).join('');
  html(`
  <section>
    <h2>Your routine</h2>
    ${r.am.length ? `<div class="card"><h3>☀ Morning</h3><ol class="steps">${list(r.am)}</ol></div>` : ''}
    ${r.pm.length ? `<div class="card"><h3>☾ Evening</h3><ol class="steps">${list(r.pm)}</ol></div>` : ''}
    ${r.weekly?.length ? `<div class="card"><h3>Wash days</h3><ol class="steps">${list(r.weekly)}</ol></div>` : ''}
    ${r.notes.map((n) => `<div class="note">${esc(n)}</div>`).join('')}
    <h3>Why it changed</h3>
    <ol class="log">${[...P.routineLog].reverse().map((l) => `<li><small>${fmtDate(l.date)}</small><b>${esc(l.change)}</b><span>${esc(l.why)}</span></li>`).join('')}</ol>
  </section>`);
}

// ---------------- Passport ----------------

function passport() {
  const a = assess(P, store.now());
  const row = (k, v) => `<tr><th>${k}</th><td>${v || '–'}</td></tr>`;
  html(`
  <section>
    <h2>Skin passport</h2>
    <p class="fine">Everything below stays on this device.</p>
    <div class="card"><h3>Profile</h3><table class="kv">
      ${row('Age range', esc(P.profile.ageRange))}${row('Skin type', esc(P.profile.skinType))}${row('Phototype', esc(P.profile.phototype))}${row('Climate', esc(P.profile.climate))}</table></div>
    <div class="card"><h3>Concerns</h3><table class="kv">
      ${row('Main concern', esc(CONCERNS.find((c) => c.id === P.concerns.main)?.label))}${row('Duration', esc(P.concerns.duration))}
      ${row('Triggers', esc(P.concerns.triggers.join(', ')))}${row('Tried before', esc(P.concerns.previous))}
      ${row('Prescriptions', esc(P.concerns.prescriptions.map((id) => PRESCRIPTIONS.find((r) => r.id === id).label).join(', ')))}</table></div>
    <div class="card"><h3>Scores</h3><table class="kv">
      ${row('Severity level', `${a.level} · ${LEVELS[a.level].name}`)}${row('Acne grade (GEA-style estimate)', `${a.grade} / 5`)}
      ${row('Progress', a.progress.status.replace('_', ' '))}${row('Adaptations used', `${P.adaptCycles} of 2`)}</table></div>
    <div class="card"><h3>Scans (${P.scans.length})</h3>
      ${P.scans.length ? `<table><tr><th>Date</th><th>C</th><th>P</th><th>Pu</th><th>N</th><th>M</th><th>Red</th></tr>
      ${P.scans.map((s) => `<tr><td>${fmtDate(s.date)}${s.photo ? ` <img src="${s.photo}" alt="" class="thumb">` : ''}</td><td>${s.counts.comedone}</td><td>${s.counts.papule}</td><td>${s.counts.pustule}</td><td>${s.counts.nodule}</td><td>${s.counts.mark}</td><td>${s.redness ?? '–'}</td></tr>`).join('')}</table>` : '<p>No scans yet.</p>'}</div>
    <div class="card"><h3>Outcomes</h3><table class="kv">
      ${row('Check-ins', P.checkins.length)}${row('Average adherence', P.checkins.length ? `${(P.checkins.reduce((s, c) => s + c.adherence, 0) / P.checkins.length).toFixed(1)} days/week` : '')}
      ${row('Irritation reports', P.checkins.filter((c) => c.irritation || c.stinging >= 6).length)}${row('Escalations', P.escalations.length)}</table></div>
    <div class="card"><h3>Privacy and your rights</h3>
      <p class="fine">${P.consent ? `Consent given ${fmtDate(P.consent.date)} (privacy notice version ${esc(P.consent.noticeVersion)})${P.consent.guardian ? ', with a parent or guardian' : ''}.` : P.demo ? 'Demo profile: made-up data. You\'ll be asked for consent before using your own photos.' : 'No consent recorded yet.'}
        Stored only in this browser on this phone. <a href="#/privacy">Privacy notice</a></p>
      <label class="choice"><input type="checkbox" id="kp" ${P.settings.keepPhotos ? 'checked' : ''}><span>Keep scan photos on this phone<small>Turning this off deletes stored photos now.</small></span></label>
      <div class="row"><button class="btn ghost" id="export">Download my data</button><button class="btn danger" id="del">Delete everything</button></div>
      <p class="fine">Deleting erases your passport, photos and consent from this phone. It can't be undone.</p></div>
    <div class="card demo"><h3>Demo tools</h3><p class="fine">For pitching: move the app clock forward to simulate the 2-week loop.</p>
      <div class="row"><button class="btn ghost" id="adv">+14 days</button><button class="btn ghost" id="reset">Reset clock</button></div></div>
  </section>`);
  document.getElementById('kp').onchange = (e) => {
    P.settings.keepPhotos = e.target.checked;
    if (!e.target.checked) P.scans.forEach((s) => delete s.photo);
    if (P.consent) P.consent = { ...P.consent, keepPhotos: e.target.checked, photosChanged: new Date().toISOString() };
    persist(); render();
  };
  document.getElementById('export').onclick = () => {
    if (window.confirm('The file contains your skin and health information. Keep it somewhere private. Download it?')) store.exportJson(P);
  };
  document.getElementById('del').onclick = () => {
    if (!window.confirm('Delete your skin passport, photos and consent from this phone? This can\'t be undone.')) return;
    store.wipe(); P = null; go('/welcome');
  };
  document.getElementById('adv').onclick = () => { store.advanceClock(14); render(); };
  document.getElementById('reset').onclick = () => { localStorage.removeItem('skinova.clockOffsetDays'); render(); };
}

// ---------------- Privacy notice (GDPR Art. 12–14) ----------------

function privacy() {
  html(`
  <section class="notice">
    <h2>Privacy notice</h2>
    <p class="fine">Version ${store.PRIVACY_VERSION}. Skinova is a student concept prototype for L'Oréal Brandstorm 2027. It is not an official La Roche-Posay or L'Oréal service.</p>

    <h3>The short version</h3>
    <ul class="bullets">
      <li>Everything you enter and every photo you take is processed <b>only on your phone</b>, in this browser.</li>
      <li>Nothing is sent to us or to anyone else. There is no account, no cloud storage, no analytics, no advertising and no tracking cookies.</li>
      <li>You can download or delete all of it at any time in <b>Passport → Privacy and your rights</b>.</li>
    </ul>

    <h3>What Skinova processes</h3>
    <ul class="bullets">
      <li>Profile: age range, skin type, self-reported sun reaction (phototype), climate.</li>
      <li>Health information (special-category data under GDPR Art. 9): skin concern, spot counts, redness, treatments and prescriptions, optional pregnancy status, safety answers, check-in answers.</li>
      <li>Photos: analysed on the phone, then discarded. They are kept only if you switch on “keep my scan photos”.</li>
      <li>Your consent record: date, privacy notice version and choices.</li>
    </ul>
    <p>Skinova does not try to identify you from your face. It does not guess your ethnicity, and it does not use your photos to build a biometric template.</p>

    <h3>Why, and on what legal basis</h3>
    <p>To build your skin passport, suggest a cosmetic routine, track progress against your own baseline and tell you when to see a dermatologist. The legal basis is your <b>explicit consent</b> (GDPR Art. 6(1)(a) and Art. 9(2)(a)). Photo storage has its own separate, optional consent.</p>

    <h3>Where it is stored, and for how long</h3>
    <p>In this browser's local storage on your phone, until you delete it. Deleting the app's data, using “Delete everything” or clearing your browser's site data erases it. We cannot see it, recover it or delete it for you, because we never receive it.</p>
    <p>Storing the passport on your phone is strictly necessary for the service you asked for (ePrivacy Directive Art. 5(3)), so no cookie banner is needed. Skinova sets no cookies.</p>

    <h3>Who else receives data</h3>
    <p>No one receives your passport or photos. The app's files are delivered by its hosting provider, GitHub Pages (GitHub, Inc., USA). Like any website host, it receives your IP address and browser details when the files load. GitHub is certified under the EU–US Data Privacy Framework. The app loads nothing from any other site: no fonts, CDNs, analytics or ads.</p>

    <h3>Automated suggestions and AI</h3>
    <ul class="bullets">
      <li>Routine changes and “see a dermatologist” advice come from fixed, published rules (see Learn). They are suggestions, not decisions about you, and you can always ask a doctor or pharmacist.</li>
      <li>An AI model may count spots on your photo. It runs on your phone and shows you the result, which you can correct. It only recognises acne and never gives a final diagnosis.</li>
    </ul>

    <h3>Children</h3>
    <p>Skinova is for people aged 13 and over. If you are 13–15, a parent or guardian must agree before you use it.</p>

    <h3>Your rights</h3>
    <p>Under the GDPR you have these rights:</p>
    <ul class="bullets">
      <li>See your data (Passport) and get a copy of it (Download my data).</li>
      <li>Correct it: redo a scan or check-in.</li>
      <li>Delete it (Delete everything).</li>
      <li>Withdraw consent at any time by deleting. This doesn't affect what was processed before.</li>
      <li>Complain to your national data protection authority.</li>
    </ul>

    <h3>Not medical advice</h3>
    <p>Skinova is not a medical device and does not diagnose. For anything worrying, see a doctor or pharmacist.</p>

    <h3>Contact</h3>
    <p>The project team, through the project's GitHub repository. A launched product would name its data controller and data protection officer here.</p>
    <a class="btn ghost" href="#/${P ? 'passport' : 'welcome'}">Back</a>
  </section>`);
}

// ---------------- Learn ----------------

function learn() {
  html(`
  <section>
    <h2>How Skinova decides</h2>
    <h3>Severity levels</h3>
    ${LEVELS.map((l) => levelBadge(l.level)).join('')}
    <div class="note">Red flags are fixed rules, never AI: a changing, asymmetric or bleeding mole; pain, fever or pus; rapid spread; eye involvement; pregnancy with acne-medication questions; no improvement after two adaptations.</div>
    <h3>Condition pathways</h3>
    ${PATHWAYS.map((p) => `<details class="card"><summary><b>${p.title}</b> <em class="tag">${p.status}</em></summary>
      <dl><dt>What goes wrong</dt><dd>${p.mechanism}</dd><dt>What skin needs</dt><dd>${p.needs}</dd><dt>La Roche-Posay</dt><dd>${p.products}</dd>
      <dt>Phone tracks</dt><dd>${p.tracks}</dd><dt>Refer when</dt><dd>${p.refer}</dd></dl></details>`).join('')}
    <h3>What the app may adjust</h3>
    <div class="scroll"><table><tr><th>Active</th><th>EU status</th><th>App can adjust?</th></tr>
    ${ACTIVES.map((a) => `<tr><td>${a.active}</td><td>${a.status}</td><td>${a.app}</td></tr>`).join('')}</table></div>
    <p class="fine">EU limits are from the project brief and still to be verified against CosIng and the current Annexes.</p>
    <h3>Lesion detector</h3>
    <div class="card" id="modelcard"><p class="fine">Checking for an installed model…</p></div>
    <h3>What a phone can and can't measure</h3>
    <ul class="bullets"><li>Can: lesion counts and types, redness vs your own baseline, visible marks, texture.</li>
    <li>Can't: barrier function, hydration, sebum quantity, anything diagnostic. A pharmacy device can add those later.</li></ul>
    ${P ? '' : '<a class="btn primary" href="#/welcome">Back</a>'}
  </section>`);
  detectorInfo().then((m) => {
    const el = document.getElementById('modelcard');
    if (!el) return;
    el.innerHTML = m ? `
      <p>An AI model counts spots on your photo <b>on your phone</b>; it shows you the result, and you can correct it if something looks wrong. It only recognises acne and never gives a final diagnosis.</p>
      <table class="kv">
        <tr><th>Model</th><td>${esc(m.arch)} · version ${esc(m.version)}</td></tr>
        <tr><th>Trained on</th><td>${esc(m.dataset)} (${esc(m.n_train)} photos; tested on ${esc(m.n_val)})</td></tr>
        <tr><th>Count error</th><td>±${esc(m.count?.mae)} spots on average (typical photo: ${esc(m.count?.mean_true)} spots)</td></tr>
        <tr><th>Detection</th><td>precision ${esc(m.metrics?.precision)}, recall ${esc(m.metrics?.recall)}, mAP50 ${esc(m.metrics?.mAP50)}</td></tr>
        <tr><th>Limits</th><td>${esc(m.skin_tone_note)}</td></tr>
      </table>`
      : '<p>No detector model is installed yet: spots are counted by tapping. Train one with <code>training/train_acne_detector.ipynb</code>.</p>';
  });
}

// ---------------- Demo data (runs through the real rules engine) ----------------

function buildDemo() {
  store.wipe();
  const p = store.newPassport();
  p.demo = true; // synthetic data; consent is asked before any real photo or answer is used
  Object.assign(p.profile, { ageRange: '18-24', skinType: 'oily', phototype: 'IV', climate: 'hot-humid' });
  Object.assign(p.concerns, { main: 'acne', duration: '3-12m', triggers: ['stress', 'sport/sweat'] });
  Object.assign(p.selfEstimate, { redSpots: 'several', comedones: 'many', marks: true });
  const t = store.now();
  const D = 86400000;
  const series = [
    { d: 42, c: { comedone: 16, papule: 7, pustule: 4, nodule: 0, mark: 5 }, red: 14.2 },
    { d: 28, c: { comedone: 15, papule: 7, pustule: 3, nodule: 0, mark: 5 }, red: 13.9, ci: { stinging: 7, irritation: true, adherence: 6 } },
    { d: 14, c: { comedone: 11, papule: 5, pustule: 2, nodule: 0, mark: 6 }, red: 12.8, ci: { stinging: 1, irritation: false, adherence: 6 } },
    { d: 0, c: { comedone: 8, papule: 3, pustule: 1, nodule: 0, mark: 6 }, red: 11.9, ci: { stinging: 1, irritation: false, adherence: 7 } },
  ];
  p.createdAt = new Date(t - 42 * D).toISOString();
  series.forEach((s, i) => {
    const at = t - s.d * D;
    p.scans.push({ id: String(at), date: new Date(at).toISOString(), zone: 'face', counts: s.c, redness: s.red, markers: [], method: 'demo' });
    if (i === 0) {
      const a = assess(p, at);
      p.assessments.push(slimAssessment(a));
      const { plan, log } = initialPlan(p, a, at);
      p.plan = plan; p.routineLog.push(...log);
    } else {
      const ci = { date: new Date(at).toISOString(), oiliness: 5, newSpots: 2, qol: 3, ...s.ci };
      const r = adapt(p, ci, at);
      p.plan = r.plan; p.adaptCycles = r.adaptCycles; p.routineLog.push(...r.log);
      p.checkins.push({ ...ci, outcome: r.outcome });
      p.assessments.push(slimAssessment(r.assessment));
    }
  });
  return p;
}

render();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
