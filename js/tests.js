// Browser test runner for the rule layer and image analysis. Open tests.html.
import { acneGrade, assess, computeProgress, adapt, initialPlan, buildRoutine, emptyCounts } from './rules.js';
import { analyseImage, localRedness } from './analysis.js';
import { letterboxGeometry, toTensor, decodeYolo, nms, appType, suggestType } from './detector.js';
import { consentRecord, PRIVACY_VERSION } from './store.js';

const results = [];
const test = (name, fn) => {
  try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, msg: e.message }); }
};
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const ok = (v, m = 'expected truthy') => { if (!v) throw new Error(m); };

const D = 86400000;
const T0 = Date.UTC(2026, 0, 1);
const counts = (o) => ({ ...emptyCounts(), ...o });
const scanAt = (days, c) => ({ date: new Date(T0 + days * D).toISOString(), zone: 'face', counts: counts(c) });

function base(over = {}) {
  return {
    profile: { skinType: 'oily', phototype: 'III' },
    concerns: { main: 'acne', prescriptions: [], pregnant: false, hormonalSigns: false },
    selfEstimate: {},
    safety: {},
    scans: [], checkins: [], adaptCycles: 0, plan: null,
    ...over,
  };
}
function started(scans, over = {}) {
  const p = base({ scans, ...over });
  const a = assess(p, T0);
  p.plan = initialPlan(p, a, T0).plan;
  return p;
}

// --- acne grade
test('grade 0 when clear', () => eq(acneGrade(counts({})), 0));
test('grade 1 almost clear', () => eq(acneGrade(counts({ comedone: 3, papule: 1 })), 1));
test('grade 2 mild', () => eq(acneGrade(counts({ comedone: 15, papule: 4, pustule: 2 })), 2));
test('grade 3 moderate', () => eq(acneGrade(counts({ comedone: 10, papule: 12, pustule: 6 })), 3));
test('grade 4 severe', () => eq(acneGrade(counts({ papule: 25, pustule: 15 })), 4));
test('grade 5 with any nodule', () => eq(acneGrade(counts({ comedone: 2, nodule: 1 })), 5));

// --- levels and red flags
test('level 0: no lesions, no marks', () => eq(assess(base({ scans: [scanAt(0, {})] }), T0).level, 0));
test('level 1: marks only', () => eq(assess(base({ scans: [scanAt(0, { mark: 4 })] }), T0).level, 1));
test('level 1: mild acne', () => eq(assess(base({ scans: [scanAt(0, { comedone: 12, papule: 3 })] }), T0).level, 1));
test('level 2: inflammatory acne', () => eq(assess(base({ scans: [scanAt(0, { papule: 12, pustule: 6 })] }), T0).level, 2));
test('level 3: nodules', () => eq(assess(base({ scans: [scanAt(0, { nodule: 1 })] }), T0).level, 3));
test('level 3: scarring', () => eq(assess(base({ scans: [scanAt(0, { papule: 2 })], safety: { scarring: true } }), T0).level, 3));
test('prescription lifts level to at least 2', () => eq(assess(base({ scans: [scanAt(0, { comedone: 4 })], concerns: { main: 'acne', prescriptions: ['adapalene'] } }), T0).level, 2));
test('interview estimate used before first scan', () => eq(assess(base({ selfEstimate: { redSpots: 'several', comedones: 'few' } }), T0).level, 2));
for (const k of ['moleChange', 'painFeverPus', 'rapidSpread', 'eye']) {
  test(`red flag ${k} forces level 3`, () => {
    const a = assess(base({ scans: [scanAt(0, { comedone: 2 })], safety: { [k]: true } }), T0);
    eq(a.level, 3); ok(a.redFlags.some((f) => f.id === k));
  });
}
test('pregnancy + acne medication question is a red flag', () => {
  const a = assess(base({ concerns: { main: 'acne', prescriptions: [], pregnant: true }, safety: { rxQuestion: true } }), T0);
  ok(a.redFlags.some((f) => f.id === 'pregnancyRx'));
});
test('pregnancy alone is not a red flag', () => eq(assess(base({ concerns: { main: 'acne', prescriptions: [], pregnant: true } }), T0).redFlags.length, 0));
test('acne + hormonal signs is referred', () => eq(assess(base({ concerns: { main: 'acne', prescriptions: [], hormonalSigns: true } }), T0).level, 3));

// --- progress engine
test('progress: single scan is baseline', () => eq(computeProgress([scanAt(0, { papule: 5 })]).status, 'baseline'));
test('progress: early under 4 weeks', () => eq(computeProgress([scanAt(0, { papule: 5 }), scanAt(14, { papule: 5 })]).status, 'early'));
test('progress: on track with ≥20% fewer', () => eq(computeProgress([scanAt(0, { papule: 10 }), scanAt(14, { papule: 7 })]).status, 'on_track'));
test('progress: stalled at 4 weeks', () => eq(computeProgress([scanAt(0, { papule: 10 }), scanAt(28, { papule: 9 })]).status, 'stalled'));

// --- initial plan
test('plan: mild acne on oily skin starts Duo+M nightly', () => eq(started([scanAt(0, { comedone: 10, papule: 3 })]).plan.duo, 'nightly'));
test('plan: sensitive skin starts Duo+M every other night', () => eq(started([scanAt(0, { comedone: 10 })], { profile: { skinType: 'sensitive' } }).plan.duo, 'alternate'));
test('plan: marks only starts Mela B3, no Duo+M', () => {
  const p = started([scanAt(0, { mark: 4 })]);
  eq(p.plan.melaB3, true); eq(p.plan.duo, 'none');
});
test('plan: level 3 is gentle care only', () => eq(started([scanAt(0, { nodule: 1 })]).plan.gentleOnly, true));

// --- adapt loop
const ci = (o = {}) => ({ stinging: 0, irritation: false, adherence: 6, ...o });
test('adapt: irritation pauses newest active and adds Cicaplast', () => {
  const p = started([scanAt(0, { comedone: 10, papule: 3 }), scanAt(14, { comedone: 10, papule: 3 })]);
  const r = adapt(p, ci({ stinging: 7 }), T0 + 14 * D);
  eq(r.outcome, 'calm'); eq(r.plan.duo, 'alternate'); eq(r.plan.cicaplast, true);
});
test('adapt: calm skin removes Cicaplast and resumes Duo+M', () => {
  const p = started([scanAt(0, { comedone: 10, papule: 3 }), scanAt(14, { comedone: 10, papule: 3 })]);
  Object.assign(p.plan, { duo: 'paused', cicaplast: true });
  const r = adapt(p, ci({ stinging: 1 }), T0 + 14 * D);
  eq(r.plan.cicaplast, false); eq(r.plan.duo, 'alternate');
});
test('adapt: first stall steps Duo+M up to nightly', () => {
  const p = started([scanAt(0, { comedone: 10 }), scanAt(28, { comedone: 10 })], { profile: { skinType: 'dry' } });
  const r = adapt(p, ci(), T0 + 28 * D);
  eq(r.outcome, 'step_up'); eq(r.plan.duo, 'nightly'); eq(r.adaptCycles, 1);
});
test('adapt: next stall adds salicylic-acid cleanser', () => {
  const p = started([scanAt(0, { comedone: 10 }), scanAt(28, { comedone: 10 })]);
  p.adaptCycles = 1;
  const r = adapt(p, ci(), T0 + 28 * D);
  eq(r.plan.saCleanser, true); eq(r.adaptCycles, 2);
});
test('adapt: no salicylic-acid step-up on a prescription retinoid', () => {
  const p = started([scanAt(0, { comedone: 10 }), scanAt(28, { comedone: 10 })], { concerns: { main: 'acne', prescriptions: ['tretinoin'] } });
  p.plan.duo = 'nightly';
  const r = adapt(p, ci(), T0 + 28 * D);
  eq(r.plan.saCleanser, false);
});
test('adapt: stalled after two adaptations refers', () => {
  const p = started([scanAt(0, { comedone: 10 }), scanAt(28, { comedone: 10 })]);
  p.adaptCycles = 2;
  const r = adapt(p, ci(), T0 + 28 * D);
  eq(r.outcome, 'refer'); ok(r.assessment.redFlags.some((f) => f.id === 'noImprovement'));
});
test('adapt: level 2 with no progress by week 8 refers', () => {
  const p = started([scanAt(0, { papule: 12, pustule: 6 }), scanAt(56, { papule: 12, pustule: 5 })]);
  const r = adapt(p, ci(), T0 + 56 * D);
  eq(r.outcome, 'refer');
});
test('adapt: low adherence coaches instead of stepping up', () => {
  const p = started([scanAt(0, { comedone: 10 }), scanAt(28, { comedone: 10 })]);
  const r = adapt(p, ci({ adherence: 2 }), T0 + 28 * D);
  eq(r.outcome, 'coach'); eq(r.adaptCycles, 0);
});
test('adapt: on track with marks adds Mela B3', () => {
  const p = started([scanAt(0, { comedone: 10, papule: 4, mark: 3 }), scanAt(28, { comedone: 5, papule: 1, mark: 3 })]);
  const r = adapt(p, ci(), T0 + 28 * D);
  eq(r.outcome, 'add_marks'); eq(r.plan.melaB3, true);
});
test('adapt: never two new actives within 14 days', () => {
  const p = started([scanAt(0, { comedone: 10, papule: 4, mark: 3 }), scanAt(7, { comedone: 5, papule: 1, mark: 3 })]);
  const r = adapt(p, ci(), T0 + 7 * D);
  eq(r.plan.melaB3, false);
});

// --- routine
test('routine: sunscreen every morning', () => {
  const p = started([scanAt(0, { comedone: 10 })]);
  ok(buildRoutine(p.plan, p).am.some((s) => s.key === 'anthelios'));
});
test('routine: gentle care has no Duo+M', () => {
  const p = started([scanAt(0, { nodule: 1 })]);
  const r = buildRoutine(p.plan, p);
  ok(![...r.am, ...r.pm].some((s) => s.key === 'duoM'));
});
test('routine: pregnancy note shown', () => {
  const p = started([scanAt(0, { comedone: 10 })], { concerns: { main: 'acne', prescriptions: [], pregnant: true } });
  ok(buildRoutine(p.plan, p).notes.some((n) => n.includes('Pregnancy')));
});

// --- image quality gate
function img(w, h, fn) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = fn(x, y); const i = (y * w + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
  }
  return { data, width: w, height: h };
}
const skinNoise = (x, y) => { const n = ((x * 37 + y * 91) % 17) * 4; return [190 + n / 4, 140 + n / 3, 120 + n / 4]; };
test('quality: textured well-lit image passes', () => ok(analyseImage(img(120, 160, (x, y) => ((x + y) % 2 ? [200, 150, 130] : [150, 110, 95]))).ok));
test('quality: dark image fails', () => ok(!analyseImage(img(120, 160, (x, y) => [30, 20, 20].map((v) => v + ((x + y) % 2) * 20))).ok));
test('quality: flat (blurry) image fails', () => {
  const q = analyseImage(img(120, 160, () => [180, 140, 120]));
  ok(!q.ok); ok(q.issues.some((i) => i.startsWith('Blurry')));
});
test('quality: glare fails', () => ok(!analyseImage(img(120, 160, (x, y) => (y < 60 ? [255, 255, 255] : skinNoise(x, y)))).ok));
test('redness: redder skin scores higher', () => {
  const a = analyseImage(img(80, 80, () => [200, 160, 140])).redness;
  const b = analyseImage(img(80, 80, () => [210, 120, 115])).redness;
  ok(b > a, `${b} should be > ${a}`);
});

// --- detector maths
test('letterbox: portrait fits height, centred', () => {
  const g = letterboxGeometry(500, 1000, 1024);
  eq([g.nw, g.nh, g.padX, g.padY], [512, 1024, 256, 0]);
});
test('toTensor: RGBA to CHW in [0,1]', () => {
  const t = toTensor([255, 0, 51, 255], 1); // one pixel
  ok(Math.abs(t[0] - 1) < 1e-6 && t[1] === 0 && Math.abs(t[2] - 0.2) < 1e-6);
});
test('decode: box maps back to source image and NMS keeps one', () => {
  // 2 candidates of class 0 on the same spot + 1 below threshold; input 100px, source 200x100 (scale 0.5, padY 25)
  const N = 3, nc = 1;
  const d = new Float32Array((4 + nc) * N);
  const set = (i, cx, cy, w, h, s) => { d[i] = cx; d[N + i] = cy; d[2 * N + i] = w; d[3 * N + i] = h; d[4 * N + i] = s; };
  set(0, 50, 50, 10, 10, 0.9); set(1, 51, 50, 10, 10, 0.8); set(2, 20, 30, 4, 4, 0.1);
  const geo = letterboxGeometry(200, 100, 100);
  const out = decodeYolo(d, [1, 4 + nc, N], { conf: 0.25, iou: 0.45, geo, srcW: 200, srcH: 100 });
  eq(out.length, 1);
  ok(Math.abs(out[0].x - 0.5) < 1e-6 && Math.abs(out[0].y - 0.5) < 1e-6, JSON.stringify(out[0]));
  ok(Math.abs(out[0].w - 0.1) < 1e-6 && Math.abs(out[0].h - 0.2) < 1e-6, JSON.stringify(out[0]));
});
test('decode: NMS keeps overlapping boxes of different classes', () => {
  eq(nms([{ x1: 0, y1: 0, x2: 10, y2: 10, cls: 0, score: 0.9 }, { x1: 0, y1: 0, x2: 10, y2: 10, cls: 1, score: 0.8 }], 0.45).length, 2);
});
test('class names map to lesion types', () => {
  eq(['Blackheads', 'papules', 'Pustule', 'cyst', 'fore', 'acne'].map(appType), ['comedone', 'papule', 'pustule', 'nodule', null, null]);
});
test('redness: red spot on skin suggests papule, skin-coloured spot comedone', () => {
  const spot = (rgb) => img(60, 60, (x, y) => ((x - 30) ** 2 + (y - 30) ** 2 <= 25 ? rgb : [200, 160, 140]));
  const box = { x: 0.5, y: 0.5, w: 10 / 60, h: 10 / 60 };
  const red = localRedness(spot([200, 110, 110]), box);
  const dark = localRedness(spot([120, 100, 90]), box);
  eq(suggestType(red), 'papule', `red delta ${red}`);
  eq(suggestType(dark), 'comedone', `dark delta ${dark}`);
});

// --- consent record
test('consent record: explicit, versioned, separate photo choice', () => {
  const c = consentRecord({ guardian: true, keepPhotos: false });
  eq([c.healthData, c.guardian, c.keepPhotos, c.noticeVersion], [true, true, false, PRIVACY_VERSION]);
  ok(!Number.isNaN(Date.parse(c.date)));
});


// --- non-acne pathways (care.js)
const careP = (main, care = {}, log = [[0, 5]], over = {}) => base({
  concerns: { main, prescriptions: [], pregnant: false, hormonalSigns: false },
  profile: { skinType: 'dry', phototype: 'III' },
  care: { symptom: log[0][1], ...care },
  careLog: log.map(([d, score]) => ({ date: new Date(T0 + d * D).toISOString(), score })),
  ...over,
});
const keys = (r) => [...r.am, ...r.pm, ...r.weekly].map((s) => s.key);

test('dry: mild itch, small patches is level 1 with Lipikar routine', () => {
  const p = careP('dry', { sleep: '0', extent: 'small' }, [[0, 4]]);
  const a = assess(p, T0);
  eq(a.level, 1);
  const r = buildRoutine(initialPlan(p, a, T0).plan, p);
  ok(keys(r).includes('lipikarBaume') && keys(r).includes('lipikarSyndet') && keys(r).includes('anthelios'), 'Lipikar + Anthelios');
  ok(!keys(r).includes('duoM'), 'no acne actives');
});
test('dry: strong itch or disturbed sleep is level 2', () => {
  eq(assess(careP('dry', { sleep: '0', extent: 'small' }, [[0, 8]]), T0).level, 2);
  eq(assess(careP('dry', { sleep: '3-4', extent: 'small' }, [[0, 3]]), T0).level, 2);
});
test('dry: widespread flare or itch waking most nights is referred', () => {
  eq(assess(careP('dry', { sleep: '0', extent: 'widespread' }), T0).level, 3);
  eq(assess(careP('dry', { sleep: '5+', extent: 'small' }), T0).level, 3);
});
test('dry: no change at 2 weeks steps up once, no change after that refers', () => {
  let p = careP('dry', { sleep: '0', extent: 'small' }, [[0, 6]]);
  p.plan = initialPlan(p, assess(p, T0), T0).plan;
  p.careLog.push({ date: new Date(T0 + 14 * D).toISOString(), score: 6 });
  const r1 = adapt(p, { symptom: 6, adherence: 7 }, T0 + 14 * D);
  eq(r1.outcome, 'step_up');
  ok(keys(buildRoutine(r1.plan, p)).includes('cicaplast'), 'Cicaplast added on patches');
  p = { ...p, plan: r1.plan, adaptCycles: r1.adaptCycles };
  eq(assess(p, T0 + 14 * D).level < 3, true, 'not referred on the same check-in');
  p.careLog.push({ date: new Date(T0 + 28 * D).toISOString(), score: 6 });
  eq(adapt(p, { symptom: 6, adherence: 7 }, T0 + 28 * D).outcome, 'refer');
});
test('dry: itch down 2+ points is on track', () => {
  const p = careP('dry', { sleep: '0', extent: 'small' }, [[0, 6], [14, 3]]);
  p.plan = initialPlan(p, assess(p, T0), T0).plan;
  eq(adapt(p, { symptom: 3, adherence: 7 }, T0 + 14 * D).outcome, 'on_track');
});
test('redness: Rosaliac AR routine, frequent flushing is level 2', () => {
  const p = careP('redness', { flushDays: '1-3', stinging: 1 });
  const a = assess(p, T0);
  eq(a.level, 1);
  ok(keys(buildRoutine(initialPlan(p, a, T0).plan, p)).includes('rosaliac'), 'Rosaliac AR');
  eq(assess(careP('redness', { flushDays: 'daily' }), T0).level, 2);
});
test('redness: bumps, thickening nose or 3+ inflamed spots on a photo refer', () => {
  eq(assess(careP('redness', { flushDays: '0', bumps: true }), T0).level, 3);
  eq(assess(careP('redness', { flushDays: '0', noseThick: true }), T0).level, 3);
  eq(assess(careP('redness', { flushDays: '0' }, [[0, 5]], { scans: [scanAt(0, { papule: 2, pustule: 1 })] }), T0).level, 3);
  eq(assess(careP('redness', { flushDays: '0' }, [[0, 5]], { scans: [scanAt(0, { papule: 2 })] }), T0).level, 1);
  eq(assess(careP('redness', { flushDays: '0' }, [[0, 5]], { scans: [scanAt(0, { papule: 1, comedone: 2 })] }), T0).level, 3, 'any spot type counts on red skin');
});
test('redness: eye symptoms are a red flag', () => {
  eq(assess(careP('redness', { flushDays: '0' }, [[0, 5]], { safety: { eye: true } }), T0).level, 3);
});
test('barrier: Cicaplast every evening, wounds refer, medication cause is level 2', () => {
  const p = careP('barrier', { cause: ['actives'] }, [[0, 4]]);
  const a = assess(p, T0);
  eq(a.level, 1);
  ok(buildRoutine(initialPlan(p, a, T0).plan, p).pm.some((s) => s.key === 'cicaplast'), 'Cicaplast PM');
  eq(assess(careP('barrier', { wounds: true }), T0).level, 3);
  eq(assess(careP('barrier', { cause: ['medication'] }, [[0, 2]]), T0).level, 2);
});
test('scalp: Kerium DS on wash days, no face steps; hair loss or plaques refer', () => {
  const p = careP('scalp', {}, [[0, 5]]);
  const a = assess(p, T0);
  eq(a.level, 1);
  const r = buildRoutine(initialPlan(p, a, T0).plan, p);
  eq([r.am.length, r.pm.length, r.weekly[0].key], [0, 0, 'keriumDS']);
  eq(assess(careP('scalp', { hairLoss: true }), T0).level, 3);
  eq(assess(careP('scalp', { plaques: true }), T0).level, 3);
});
test('scalp: settled flakes switch Kerium DS to once a week', () => {
  const p = careP('scalp', {}, [[0, 6], [28, 1]]);
  p.plan = initialPlan(p, assess(p, T0), T0).plan;
  const r = adapt(p, { symptom: 1, adherence: 7 }, T0 + 28 * D);
  eq([r.outcome, r.plan.maintenance], ['on_track', true]);
  eq(buildRoutine(r.plan, p).weekly[0].how, 'Once a week');
});
test('care pathways: referral gives gentle care only', () => {
  const p = careP('redness', { bumps: true });
  const r = buildRoutine(initialPlan(p, assess(p, T0), T0).plan, p);
  ok(!keys(r).includes('rosaliac'), 'no pathway products when referred');
});
test('care pathways: irritation adds Cicaplast and calms first', () => {
  const p = careP('redness', { flushDays: '1-3' }, [[0, 5], [14, 5]]);
  p.plan = initialPlan(p, assess(p, T0), T0).plan;
  eq(adapt(p, { symptom: 5, stinging: 7, adherence: 7 }, T0 + 14 * D).outcome, 'calm');
});
// --- report
const pass = results.filter((r) => r.ok).length;
document.getElementById('summary').textContent = `${pass} / ${results.length} passed`;
document.getElementById('summary').className = pass === results.length ? 'pass' : 'fail';
document.getElementById('list').innerHTML = results.map((r) => `<li class="${r.ok ? 'pass' : 'fail'}">${r.ok ? '✓' : '✗'} ${r.name}${r.msg ? ` — ${r.msg}` : ''}</li>`).join('');
window.__testResults = { pass, total: results.length, failures: results.filter((r) => !r.ok) };
