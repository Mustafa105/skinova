// Skin passport storage. Everything stays on the device (localStorage).
// Photos are kept only with explicit opt-in; deleting the passport is one tap.

const KEY = 'skinova.passport.v1';
const CLOCK = 'skinova.clockOffsetDays';

export function now() {
  const offset = Number(localStorage.getItem(CLOCK) || 0);
  return Date.now() + offset * 24 * 60 * 60 * 1000;
}

export function advanceClock(days) {
  const offset = Number(localStorage.getItem(CLOCK) || 0) + days;
  localStorage.setItem(CLOCK, String(offset));
}

export const clockOffset = () => Number(localStorage.getItem(CLOCK) || 0);

// Version of the privacy notice the user consented to (GDPR Art. 7(1): be able to show consent).
export const PRIVACY_VERSION = '2026-12-18';

export function consentRecord({ guardian = false, keepPhotos = false } = {}) {
  return {
    healthData: true,          // Art. 9(2)(a) explicit consent, on-device processing only
    keepPhotos,                // separate, optional consent for storing photos
    guardian,                  // Art. 8: parent/guardian agreed (ages 13–15)
    noticeVersion: PRIVACY_VERSION,
    date: new Date().toISOString(), // real time, never the demo clock
  };
}

export function newPassport() {
  return {
    version: 1,
    id: crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2),
    createdAt: new Date(now()).toISOString(),
    profile: { ageRange: '', phototype: '', climate: '', skinType: '' },
    concerns: { main: 'acne', duration: '', triggers: [], previous: '', prescriptions: [], pregnant: false, hormonalSigns: false },
    selfEstimate: { redSpots: 'none', comedones: 'none', nodules: false, marks: false },
    care: {},     // answers for the non-acne pathways (see care.js)
    careLog: [],  // one symptom score (0–10) per interview/check-in, for those pathways
    safety: { moleChange: false, painFeverPus: false, rapidSpread: false, eye: false, rxQuestion: false, scarring: false, oozing: false },
    scans: [],
    checkins: [],
    assessments: [],
    plan: null,
    routineLog: [],
    escalations: [],
    adaptCycles: 0,
    settings: { keepPhotos: false },
    consent: null,
    demo: false,
  };
}

export function load() {
  try {
    const old = localStorage.getItem('skinloop.passport.v1'); // pre-rename key
    if (old && !localStorage.getItem(KEY)) localStorage.setItem(KEY, old);
    localStorage.removeItem('skinloop.passport.v1');
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function save(p) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
    return true;
  } catch {
    // Storage full (usually photos): drop stored photos and retry.
    p.scans.forEach((s) => delete s.photo);
    localStorage.setItem(KEY, JSON.stringify(p));
    return false;
  }
}

// Erasure (Art. 17) and withdrawal of consent (Art. 7(3)): removes everything Skinova stored.
export function wipe() {
  Object.keys(localStorage).filter((k) => k.startsWith('skinova.') || k.startsWith('skinloop.')).forEach((k) => localStorage.removeItem(k));
}

export function exportJson(p) {
  const blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'skin-passport.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
