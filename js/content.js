// Static content from the Brandstorm 2027 brief: products, pathways, actives, levels.
// Product names come from the brief. Claims are limited to what the brief states.

export const PRODUCTS = {
  effaclarGel: {
    name: 'Effaclar Purifying Foaming Gel',
    role: 'Gentle soap-free cleanser for oily, acne-prone skin',
    kind: 'cleanser',
  },
  effaclarSA: {
    name: 'Effaclar salicylic-acid cleanser',
    role: 'Step-up cleanser: keratolytic, helps unclog pores (salicylic acid within the EU 2% limit)',
    kind: 'cleanser',
    active: 'salicylic acid',
  },
  tolerianeCleanser: {
    name: 'Toleriane gentle cleanser',
    role: 'Minimal, fragrance-free cleansing for sensitive or irritated skin',
    kind: 'cleanser',
  },
  duoM: {
    name: 'Effaclar Duo+M',
    role: 'Phylobioma (targets C. acnes phylotype IA1), niacinamide, salicylic acid + LHA, zinc PCA',
    kind: 'treatment',
    active: 'salicylic acid + LHA',
  },
  melaB3: {
    name: 'Mela B3 Serum',
    role: 'Fades post-acne marks: Melasyl + 10% niacinamide + LHA. Results take 8–12 weeks',
    kind: 'serum',
    active: 'Melasyl + niacinamide',
  },
  effaclarMat: {
    name: 'Effaclar Mat',
    role: 'Light, oil-control moisturiser',
    kind: 'moisturiser',
  },
  tolerianeMoist: {
    name: 'Toleriane moisturiser',
    role: 'Non-comedogenic hydration for dry or sensitive skin',
    kind: 'moisturiser',
  },
  cicaplast: {
    name: 'Cicaplast Baume B5+',
    role: 'Calms and repairs: 5% panthenol, madecassoside, Tribioma',
    kind: 'repair',
  },
  lipikarSyndet: {
    name: 'Lipikar Syndet AP+',
    role: 'Soap-free (syndet) cleansing for very dry, atopic-prone skin',
    kind: 'cleanser',
  },
  lipikarBaume: {
    name: 'Lipikar Baume AP+M',
    role: 'Lipid-replenishing balm: Aqua Posae Filiformis + Microresyl, 20% shea butter, 4% niacinamide',
    kind: 'moisturiser',
  },
  rosaliac: {
    name: 'Toleriane Rosaliac AR',
    role: 'Soothes redness-prone skin: Sphingobioma, Neurosensine, thermal spring water, green colour-correcting pigments',
    kind: 'moisturiser',
  },
  keriumDS: {
    name: 'Kerium DS',
    role: 'Anti-dandruff care for a flaky, itchy scalp: salicylic acid + LHA, niacinamide',
    kind: 'shampoo',
  },
  anthelios: {
    name: 'Anthelios SPF 50+',
    role: 'Daily broad-spectrum protection: UV darkens marks and worsens redness',
    kind: 'spf',
  },
};

export const LEVELS = [
  { level: 0, name: 'Skin type / concern', does: 'Routine + coaching' },
  { level: 1, name: 'Mild, condition-prone', does: 'Dermocosmetic routine, track every 2 weeks' },
  { level: 2, name: 'Moderate, needs supervision', does: 'Routine + expert check offered; refer if there is no progress' },
  { level: 3, name: 'Medical: refer', does: 'Stop, explain why, connect to a dermatologist' },
];

export const PRESCRIPTIONS = [
  { id: 'benzoyl', label: 'Benzoyl peroxide' },
  { id: 'adapalene', label: 'Adapalene' },
  { id: 'tretinoin', label: 'Tretinoin' },
  { id: 'antibiotic', label: 'Topical or oral antibiotic' },
  { id: 'isotretinoin', label: 'Isotretinoin (oral)' },
  { id: 'hormonal', label: 'Hormonal treatment' },
];

export const RETINOID_RX = ['adapalene', 'tretinoin', 'isotretinoin'];

export const CONCERNS = [
  { id: 'acne', label: 'Spots, blackheads, breakouts', live: true },
  { id: 'marks', label: 'Post-acne marks, dark spots', live: true },
  { id: 'dry', label: 'Very dry, atopic-prone skin', live: true },
  { id: 'redness', label: 'Redness, sensitivity, hot red face', live: true },
  { id: 'barrier', label: 'Irritated, damaged skin', live: true },
  { id: 'scalp', label: 'Flaky, itchy scalp', live: true },
];

export const LESION_TYPES = [
  { id: 'comedone', label: 'Blackhead / whitehead', short: 'C', color: '#257de0' },
  { id: 'papule', label: 'Red bump (papule)', short: 'P', color: '#f47230' },
  { id: 'pustule', label: 'Spot with pus (pustule)', short: 'Pu', color: '#f2a600' },
  { id: 'nodule', label: 'Deep, painful lump (nodule/cyst)', short: 'N', color: '#dc3c3d' },
  { id: 'mark', label: 'Post-acne mark', short: 'M', color: '#6a4ce2' },
];

export const PATHWAYS = [
  {
    id: 'acne', title: 'Acne-prone skin', status: 'Live in MVP',
    mechanism: 'Excess sebum, clogged pores (follicular hyperkeratinisation), C. acnes dysbiosis (IA1 dominance), inflammation. Marks follow, especially on darker phototypes.',
    needs: 'Keratolytic exfoliation, sebum control, microbiome rebalancing, soothing, non-comedogenic hydration, UV protection.',
    products: 'Effaclar Duo+M, Effaclar cleansing gel, Effaclar Mat, Anthelios. Duo+M is stated safe alongside prescribed acne treatment.',
    tracks: 'Lesion counts by type, red/brown marks, midday oiliness (self-report).',
    refer: 'Nodules or cysts, scarring, no progress after 8–12 weeks, acne with other hormonal signs.',
  },
  {
    id: 'marks', title: 'Hyperpigmentation (post-acne marks)', status: 'Live in MVP',
    mechanism: 'UV, visible light, inflammation and hormones raise melanin production and transfer.',
    needs: 'Daily UV + visible-light protection, melanin-pathway modulators, gentle exfoliation, patience (8–12 weeks).',
    products: 'Mela B3 (Melasyl, 10% niacinamide, LHA), Anthelios.',
    tracks: 'Mark count, new marks appearing.',
    refer: 'A spot that changes shape, colour or size, has irregular borders, or bleeds. Melanoma screening is never an app task.',
  },
  {
    id: 'dry', title: 'Atopic-prone, very dry skin', status: 'Live: questionnaire + redness',
    mechanism: 'Weaker barrier (filaggrin, ceramide deficit), high water loss, S. aureus overgrowth, itch–scratch cycle.',
    needs: 'Lipid replenishment, soap-free cleansing, anti-itch soothing, daily emollient.',
    products: 'Lipikar Baume AP+M, Lipikar Syndet AP+.',
    tracks: 'Dry-patch area, redness, scratch marks; itch 0–10, sleep disturbance.',
    refer: 'Oozing, crusting, yellow scabs, widespread flare, disrupted sleep, no response in 2 weeks.',
  },
  {
    id: 'redness', title: 'Sensitive, redness-prone skin', status: 'Live: redness vs your baseline',
    mechanism: 'Neurovascular hyper-reactivity, innate-immune over-activation, impaired barrier, Demodex.',
    needs: 'Neurosensory soothing, barrier repair, high UV protection, minimal formulas, trigger avoidance.',
    products: 'Toleriane Rosaliac AR, Rosaliac AR SPF 30, Toleriane cleansers.',
    tracks: 'Redness against own baseline; how often the face suddenly goes red, and what triggers it.',
    refer: 'Papules or pustules, eye symptoms, thickening skin on the nose.',
  },
  {
    id: 'barrier', title: 'Damaged or irritated barrier', status: 'Live: stinging + redness',
    mechanism: 'Over-exfoliation, irritating actives, cold and wind, side effects of medical acne treatment.',
    needs: 'Occlusion, repair support, soothing, pausing irritants.',
    products: 'Cicaplast Baume B5+.',
    tracks: 'Redness, flaking; self-reported stinging.',
    refer: 'Open wounds, burns, signs of infection.',
  },
  {
    id: 'scalp', title: 'Flaky, itchy scalp', status: 'Live: questionnaire only (no scalp photos)',
    mechanism: 'Malassezia yeast, sebum and inflammation.',
    needs: 'Keratolytic + soothing care.',
    products: 'Kerium DS.',
    tracks: 'Flaking and itch (self-report, 0–10). Scalp photos are hard to standardise on a phone, so none are taken.',
    refer: 'Patchy hair loss, thick red plaques or a rash spreading past the hairline, signs of infection, no improvement after two adaptations.',
  },
];

// From the brief; marked "from memory, to verify against CosIng and the current Annexes".
export const ACTIVES = [
  { active: 'Niacinamide, panthenol, madecassoside, ceramides, shea', status: 'Cosmetic, no specific limit', app: 'Yes: choose product and frequency' },
  { active: 'Salicylic acid', status: 'Cosmetic, Annex III: max 2% skin (3% rinse-off hair)', app: 'Yes, within the limit; not for young children' },
  { active: 'Retinol / retinyl esters', status: 'Cosmetic, Annex III (Reg. (EU) 2024/996): ~0.3% RE face, 0.05% body', app: 'Yes: start low, alternate nights, pause if irritated' },
  { active: 'Vitamin C, LHA, mild AHAs', status: 'Cosmetic', app: 'Yes: frequency and order' },
  { active: 'UV filters', status: 'Cosmetic, Annex VI list', app: 'Yes: choose SPF and format' },
  { active: 'Benzoyl peroxide, adapalene, tretinoin, topical antibiotics', status: 'Medicinal in the EU (on skin)', app: 'No: support only, as adjunct' },
  { active: 'Hydroquinone (skin lightening)', status: 'Banned in cosmetics', app: 'No' },
  { active: 'Azelaic acid 15–20%, ketoconazole, corticosteroids', status: 'Medicinal', app: 'No: refer' },
];
