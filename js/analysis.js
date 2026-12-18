// On-device image analysis: quality gate + redness index. Photos never leave the phone.
// Works on raw RGBA pixel arrays so it can be unit-tested without a camera.

export const QUALITY = {
  minBrightness: 70,   // mean luma 0–255: below = too dark
  maxBrightness: 205,  // above = washed out
  maxClipped: 0.12,    // share of blown-out pixels: flash or direct sun
  minSharpness: 20,    // variance of the Laplacian on a ~480px image
};

const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

function srgbToLinear(v) {
  v /= 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

// CIELAB a* (green–red axis), D65. Higher = redder.
export function aStar(r, g, b) {
  const R = srgbToLinear(r), G = srgbToLinear(g), B = srgbToLinear(b);
  const X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const Y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return 500 * (f(X) - f(Y));
}

/**
 * @param {{data: Uint8ClampedArray|number[], width: number, height: number}} img RGBA
 * @returns quality metrics, pass/fail and retake reasons, plus a redness index
 */
export function analyseImage(img) {
  const { data, width: w, height: h } = img;
  const gray = new Float32Array(w * h);
  let sum = 0, clipped = 0;
  for (let i = 0, p = 0; p < w * h; i += 4, p++) {
    const y = luma(data[i], data[i + 1], data[i + 2]);
    gray[p] = y;
    sum += y;
    if (y >= 250) clipped++;
  }
  const brightness = sum / (w * h);

  // Variance of the Laplacian: low = blurry.
  let lsum = 0, lsq = 0, n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      const lap = gray[p - 1] + gray[p + 1] + gray[p - w] + gray[p + w] - 4 * gray[p];
      lsum += lap; lsq += lap * lap; n++;
    }
  }
  const mean = n ? lsum / n : 0;
  const sharpness = n ? lsq / n - mean * mean : 0;

  // Redness: mean a* of skin-like pixels inside the central face oval.
  const cx = w / 2, cy = h / 2, rx = w * 0.33, ry = h * 0.4;
  let asum = 0, an = 0;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry;
      if (dx * dx + dy * dy > 1) continue;
      const i = (y * w + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (r < 40 || r < b || luma(r, g, b) > 245) continue; // skip shadows, hair/background-ish, glare
      asum += aStar(r, g, b); an++;
    }
  }
  const redness = an ? +(asum / an).toFixed(1) : null;

  const issues = [];
  if (brightness < QUALITY.minBrightness) issues.push('Too dark: face a window in daylight.');
  if (brightness > QUALITY.maxBrightness) issues.push('Too bright: step out of direct sun.');
  if (clipped / (w * h) > QUALITY.maxClipped) issues.push('Glare detected: turn off the flash.');
  if (sharpness < QUALITY.minSharpness) issues.push('Blurry: hold the phone steady at arm\'s length.');

  return {
    ok: issues.length === 0,
    issues,
    brightness: Math.round(brightness),
    clipped: +(clipped / (w * h)).toFixed(3),
    sharpness: Math.round(sharpness),
    redness,
  };
}

/**
 * How much redder a spot is than the skin around it: mean a* inside the box minus
 * mean a* in a ring around it. Box is normalised {x, y, w, h} (centre + size).
 */
export function localRedness(img, box) {
  const { data, width: W, height: H } = img;
  const cx = box.x * W, cy = box.y * H;
  const rx = Math.max(2, (box.w * W) / 2), ry = Math.max(2, (box.h * H) / 2);
  let inS = 0, inN = 0, outS = 0, outN = 0;
  const x0 = Math.max(0, Math.floor(cx - 2 * rx)), x1 = Math.min(W - 1, Math.ceil(cx + 2 * rx));
  const y0 = Math.max(0, Math.floor(cy - 2 * ry)), y1 = Math.min(H - 1, Math.ceil(cy + 2 * ry));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry;
      const d = dx * dx + dy * dy;
      if (d > 4) continue;
      const i = (y * W + x) * 4;
      const a = aStar(data[i], data[i + 1], data[i + 2]);
      if (d <= 1) { inS += a; inN++; } else if (d >= 1.7) { outS += a; outN++; }
    }
  }
  return inN && outN ? +(inS / inN - outS / outN).toFixed(1) : null;
}
