// Product pictures and the everyday-essentials picker for clear or almost-clear skin.
//
// Pictures are simple drawings of the pack shape, made here (no logos, no copied packshots),
// so the app stays self-contained and loads nothing from other sites. To use official
// La Roche-Posay packshots from the Brandstorm kit, put them in assets/products/<id>.webp
// and list the id in PACKSHOTS below.
import { PRODUCTS } from './content.js';

const PACKSHOTS = new Set([]); // e.g. new Set(['anthelios', 'effaclarGel'])

// Pack shape and accent colour per product.
const LOOK = {
  effaclarGel: { shape: 'pump', accent: '#2a9d8f' },
  effaclarSA: { shape: 'tube', accent: '#2a9d8f' },
  tolerianeCleanser: { shape: 'pump', accent: '#7aa6d6' },
  duoM: { shape: 'tube', accent: '#2a9d8f' },
  melaB3: { shape: 'dropper', accent: '#b07a3c' },
  effaclarMat: { shape: 'tube', accent: '#2a9d8f' },
  tolerianeMoist: { shape: 'jar', accent: '#7aa6d6' },
  cicaplast: { shape: 'tube', accent: '#6c8fbf' },
  anthelios: { shape: 'fluid', accent: '#f08a24' },
  lipikarSyndet: { shape: 'pump', accent: '#3d7cc9' },
  lipikarBaume: { shape: 'jar', accent: '#3d7cc9' },
  rosaliac: { shape: 'tube', accent: '#5fae8f' },
  keriumDS: { shape: 'bottle', accent: '#8a6fbf' },
};

const SHAPES = {
  tube: (a) => `<path d="M22 14h36l-4 58H26z" fill="#fff" stroke="#c9d3df" stroke-width="2"/><rect x="28" y="4" width="24" height="11" rx="2" fill="#dfe6ee"/><rect x="24" y="34" width="32" height="14" fill="${a}"/>`,
  pump: (a) => `<rect x="20" y="24" width="40" height="50" rx="6" fill="#fff" stroke="#c9d3df" stroke-width="2"/><rect x="34" y="12" width="12" height="13" fill="#dfe6ee"/><path d="M34 12h18v-5h-18z" fill="#c9d3df"/><rect x="20" y="44" width="40" height="14" fill="${a}"/>`,
  dropper: (a) => `<rect x="24" y="30" width="32" height="44" rx="5" fill="#fff" stroke="#c9d3df" stroke-width="2"/><rect x="32" y="14" width="16" height="17" rx="3" fill="${a}"/><ellipse cx="40" cy="10" rx="6" ry="6" fill="#dfe6ee"/><rect x="24" y="48" width="32" height="10" fill="${a}" opacity=".6"/>`,
  jar: (a) => `<rect x="14" y="40" width="52" height="34" rx="6" fill="#fff" stroke="#c9d3df" stroke-width="2"/><rect x="12" y="28" width="56" height="13" rx="3" fill="#dfe6ee"/><rect x="14" y="52" width="52" height="10" fill="${a}"/>`,
  bottle: (a) => `<rect x="22" y="18" width="36" height="56" rx="8" fill="#fff" stroke="#c9d3df" stroke-width="2"/><rect x="30" y="6" width="20" height="13" rx="3" fill="#dfe6ee"/><rect x="22" y="38" width="36" height="16" fill="${a}"/>`,
  fluid: (a) => `<rect x="24" y="22" width="32" height="52" rx="5" fill="#fff" stroke="#c9d3df" stroke-width="2"/><rect x="30" y="8" width="20" height="15" rx="2" fill="${a}"/><rect x="24" y="40" width="32" height="16" fill="${a}"/><circle cx="40" cy="48" r="4" fill="#fff"/>`,
};

/** A small picture of the product: the official packshot if provided, otherwise a drawing of the pack. */
export function productPicture(id, size = 64) {
  if (PACKSHOTS.has(id)) return `<img class="pack" src="assets/products/${id}.webp" width="${size}" height="${size}" alt="">`;
  const look = LOOK[id] || { shape: 'tube', accent: '#9aa9ba' };
  return `<svg class="pack" viewBox="0 0 80 80" width="${size}" height="${size}" aria-hidden="true"><rect width="80" height="80" rx="14" fill="#f2f6fa"/>${SHAPES[look.shape](look.accent)}</svg>`;
}

/**
 * Everyday care for skin without acne: cleanse, moisturise, protect, plus one extra for
 * dry, sensitive or oily skin. Cosmetic care only, no actives that treat a condition.
 */
export function essentials(skinType) {
  const oily = ['oily', 'combination'].includes(skinType);
  const delicate = ['dry', 'sensitive'].includes(skinType);
  const picks = [
    { id: oily ? 'effaclarGel' : 'tolerianeCleanser', step: 'Cleanse', when: 'Morning and evening',
      why: oily ? 'Removes excess oil without drying.' : 'Cleans without stripping your skin\'s natural oils.' },
    { id: oily ? 'effaclarMat' : 'tolerianeMoist', step: 'Moisturise', when: 'Morning and evening',
      why: oily ? 'Light hydration that keeps shine down.' : 'Keeps skin comfortable and hydrated all day.' },
    { id: 'anthelios', step: 'Protect', when: 'Every morning, all year',
      why: 'Daily SPF 50+ is the best thing you can do for healthy-looking skin: it prevents sunburn, dark spots and early lines.' },
  ];
  if (delicate) picks.push({ id: 'cicaplast', step: 'Extra comfort', when: 'When skin feels tight or irritated',
    why: 'Soothes dry or irritated patches, for example after sun, wind or shaving.' });
  return picks.map((p) => ({ ...p, product: PRODUCTS[p.id] }));
}
