// On-device acne lesion detector: a YOLOv8 model (trained with training/train_acne_detector.ipynb)
// run in the browser with onnxruntime-web. The photo never leaves the phone.
// If models/acne-detector.onnx is missing, the app falls back to manual tagging.

import { localRedness } from './analysis.js';

const MODEL_URL = new URL('../models/acne-detector.onnx', import.meta.url).href;
const META_URL = new URL('../models/model_meta.json', import.meta.url).href;
// The runtime is self-hosted (copied into vendor/ort/ by the deploy workflow), never loaded
// from a CDN: no third party receives the user's IP address (GDPR; see COMPLIANCE.md).
const ORT_BASE = new URL('../vendor/ort/', import.meta.url).href;

let metaPromise = null;
// Test hook, only on a local dev server: lets the browser tests show the automatic-result
// screen without a trained model. Never active on the deployed site.
const testHook = () => (['localhost', '127.0.0.1'].includes(location.hostname) ? window.__skinovaTestDetection : null);
let sessionPromise = null;

/** Model card (model_meta.json), or null when no model is installed. */
export function detectorInfo() {
  if (testHook()) return Promise.resolve(testHook().meta);
  metaPromise ??= fetch(META_URL, { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  return metaPromise;
}

function loadOrt() {
  if (window.ort) return Promise.resolve(window.ort);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `${ORT_BASE}ort.min.js`;
    s.onload = () => resolve(window.ort);
    s.onerror = () => reject(new Error('Could not load the ONNX runtime'));
    document.head.append(s);
  });
}

async function getSession() {
  sessionPromise ??= (async () => {
    const meta = await detectorInfo();
    if (!meta) return null;
    const ort = await loadOrt();
    ort.env.wasm.wasmPaths = ORT_BASE;
    ort.env.wasm.numThreads = 1; // no cross-origin isolation on static hosting
    ort.env.wasm.proxy = false;
    const session = await ort.InferenceSession.create(MODEL_URL, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    return { ort, session, meta };
  })().catch((e) => { sessionPromise = null; throw e; });
  return sessionPromise;
}

// ---------- Pure helpers (unit-tested in tests.js) ----------

/** Letterbox geometry: fit (w,h) into size×size keeping aspect ratio, centred. */
export function letterboxGeometry(w, h, size) {
  const scale = Math.min(size / w, size / h);
  const nw = Math.round(w * scale), nh = Math.round(h * scale);
  return { scale, nw, nh, padX: Math.floor((size - nw) / 2), padY: Math.floor((size - nh) / 2) };
}

/** RGBA bytes (size×size) → Float32 CHW tensor in [0,1]. */
export function toTensor(rgba, size) {
  const n = size * size;
  const out = new Float32Array(3 * n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    out[p] = rgba[i] / 255;
    out[n + p] = rgba[i + 1] / 255;
    out[2 * n + p] = rgba[i + 2] / 255;
  }
  return out;
}

const iou = (a, b) => {
  const x1 = Math.max(a.x1, b.x1), y1 = Math.max(a.y1, b.y1);
  const x2 = Math.min(a.x2, b.x2), y2 = Math.min(a.y2, b.y2);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const ua = (a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - inter;
  return ua > 0 ? inter / ua : 0;
};

export function nms(boxes, thr) {
  const sorted = [...boxes].sort((a, b) => b.score - a.score);
  const keep = [];
  for (const b of sorted) if (keep.every((k) => k.cls !== b.cls || iou(k, b) < thr)) keep.push(b);
  return keep;
}

/**
 * Decode YOLOv8 output [1, 4+nc, N] (cx, cy, w, h in input pixels, then class scores)
 * into boxes normalised to the source image: {x, y, w, h, cls, score}.
 */
export function decodeYolo(data, dims, { conf, iou: iouThr, geo, srcW, srcH }) {
  const [, C, N] = dims;
  const nc = C - 4;
  const raw = [];
  for (let i = 0; i < N; i++) {
    let best = 0, cls = 0;
    for (let c = 0; c < nc; c++) {
      const s = data[(4 + c) * N + i];
      if (s > best) { best = s; cls = c; }
    }
    if (best < conf) continue;
    const cx = (data[i] - geo.padX) / geo.scale;
    const cy = (data[N + i] - geo.padY) / geo.scale;
    const w = data[2 * N + i] / geo.scale;
    const h = data[3 * N + i] / geo.scale;
    raw.push({ x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2, cls, score: best });
  }
  return nms(raw, iouThr)
    .filter((b) => b.x2 > 0 && b.y2 > 0 && b.x1 < srcW && b.y1 < srcH)
    .map((b) => ({
      x: (b.x1 + b.x2) / 2 / srcW, y: (b.y1 + b.y2) / 2 / srcH,
      w: (b.x2 - b.x1) / srcW, h: (b.y2 - b.y1) / srcH,
      cls: b.cls, score: +b.score.toFixed(3),
    }));
}

/** Map a model class name to a Skinova lesion type; null = untyped ('acne'). */
export function appType(name) {
  const n = String(name || '').toLowerCase();
  if (/comedo|blackhead|whitehead/.test(n)) return 'comedone';
  if (n.includes('papul')) return 'papule';
  if (n.includes('pustul')) return 'pustule';
  if (/nodul|cyst/.test(n)) return 'nodule';
  return null;
}

/** For an untyped model: suggest a type from how much redder the spot is than the skin around it. */
export const RED_SPOT_DELTA = 4; // CIELAB a* units
export const suggestType = (delta) => (delta != null && delta >= RED_SPOT_DELTA ? 'papule' : 'comedone');

// ---------- Run ----------

/**
 * @param {HTMLCanvasElement} canvas the photo (any size; ~1024px is a good balance)
 * @returns {Promise<null | {markers, meta, ms}>} null when no model is installed
 */
export async function detectLesions(canvas) {
  if (testHook()) return testHook();
  const s = await getSession();
  if (!s) return null;
  const { ort, session, meta } = s;
  const size = meta.imgsz || 640;
  const t0 = performance.now();

  const geo = letterboxGeometry(canvas.width, canvas.height, size);
  const lb = document.createElement('canvas');
  lb.width = lb.height = size;
  const lctx = lb.getContext('2d', { willReadFrequently: true });
  lctx.fillStyle = 'rgb(114,114,114)';
  lctx.fillRect(0, 0, size, size);
  lctx.drawImage(canvas, geo.padX, geo.padY, geo.nw, geo.nh);
  const input = new ort.Tensor('float32', toTensor(lctx.getImageData(0, 0, size, size).data, size), [1, 3, size, size]);

  const out = await session.run({ [session.inputNames[0]]: input });
  const tensor = out[session.outputNames[0]];
  const boxes = decodeYolo(tensor.data, tensor.dims, { conf: meta.conf ?? 0.25, iou: meta.iou ?? 0.45, geo, srcW: canvas.width, srcH: canvas.height });

  const src = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
  const markers = boxes.map((b) => {
    const typed = appType(meta.names?.[b.cls]);
    const delta = typed ? null : localRedness(src, b);
    return { x: b.x, y: b.y, w: b.w, h: b.h, type: typed || suggestType(delta), auto: true, score: b.score, typeSource: typed ? 'model' : 'redness' };
  });
  return { markers, meta, ms: Math.round(performance.now() - t0) };
}

/** Load the model in the background so the scan feels instant. */
export function warmUp() {
  detectorInfo().then((m) => m && getSession()).catch(() => {});
}
