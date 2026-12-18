# Skinova: EU compliance review

Status: concept prototype (L'Oréal Brandstorm 2027), reviewed 18 Dec 2026.

This document lists what the app does to meet EU rules and what is still open. It is an engineering self-assessment, **not legal advice**. A launched product needs sign-off from a data protection officer and regulatory/legal counsel.

## 1. Design choice that carries most of the weight

**No personal data leaves the phone.**
- There is no backend, no account, no cloud sync, no analytics and no ads.
- Photos are analysed on the device: the quality gate, redness index and AI lesion detector all run in the browser.
- A `Content-Security-Policy` in `index.html` only allows the app to talk to its own origin. It blocks CDNs, fonts, trackers and any upload, so this promise is enforced by the browser, not just stated.
- The ONNX runtime used by the detector is self-hosted: the deploy workflow copies it into `vendor/ort/`. This is deliberate. Loading a library from a third-party CDN sends the user's IP address to that third party, which German courts have found unlawful without consent (LG München I, 3 O 17493/20, Google Fonts).

## 2. GDPR (Regulation (EU) 2016/679)

| Requirement | How the app meets it | Where |
|---|---|---|
| Lawful basis for special-category data (Art. 6, Art. 9(2)(a)) | Explicit, unbundled consent asked **before** any health question or photo. Photo storage has its own separate opt-in | `consentBlock`/`readConsent` in `js/app.js` |
| Demonstrable consent (Art. 7(1)) | Consent record stored with date, notice version and choices | `consentRecord` in `js/store.js` |
| Withdrawal as easy as giving (Art. 7(3)) | "Delete everything" in Passport withdraws consent and erases all data | `wipe` in `js/store.js` |
| Children (Art. 8) | Age asked first. Under 13 blocked. 13–15 need parent/guardian agreement (16 is the strictest EU threshold, so it is used everywhere) | `readConsent` |
| Transparency (Art. 12–13) | Plain-language privacy notice, linked from welcome, consent and passport screens | `#/privacy` |
| Data minimisation (Art. 5(1)(c)) | Age range, not birth date. No name, email or location (climate type only). Pregnancy and free text optional. Photos discarded by default and downscaled to 320 px if kept | interview, scan |
| Storage limitation (Art. 5(1)(e)) | Data lives only on the device and only until the user deletes it | `js/store.js` |
| Access and portability (Art. 15, 20) | Passport screen shows everything; "Download my data" exports machine-readable JSON | `#/passport` |
| Rectification (Art. 16) | New scans and check-ins replace old values; self-estimates are replaced by the first scan | scan, check-in |
| Erasure (Art. 17) | One-tap delete with confirmation; also removes legacy keys | `wipe` |
| Automated decisions (Art. 22) | Routine changes and referral advice are rule-based suggestions with no legal or similarly significant effect. The logic is published in the Learn screen and the user can always go to a doctor | `js/rules.js`, Learn |
| Privacy by design and default (Art. 25) | On-device processing, photos off by default, no third parties, CSP | whole app |
| Security (Art. 32) | No transmission, so no transport or server risk. Data sits in browser storage under the phone's own lock and encryption. Export warns that the file contains health data | `#/passport` |
| No biometric identification | Photos are never used to identify a person. There is no face template and no skin-tone or ethnicity inference; phototype is self-reported | `js/analysis.js`, `js/detector.js` |

## 3. ePrivacy Directive (2002/58/EC, Art. 5(3))

The app stores the passport in `localStorage`. That is strictly necessary for the service the user explicitly asked for, so no consent banner is required. There are no cookies, no analytics and no fingerprinting. The service worker caches only the app's own files.

## 4. EU AI Act (Regulation (EU) 2024/1689)

- **Transparency:** users are told that an AI model counts spots, that it runs on the phone, and that they check every result (consent screen, scan screen, Learn model card with measured error).
- **Not prohibited:** no emotion recognition, no biometric categorisation by race or ethnicity, no manipulation.
- **Risk class:** the AI Act treats AI as high-risk when it is a safety component of, or itself, a medical device that needs a notified body (Art. 6(1)). That turns on MDR qualification (section 5).
- **Model card:** `models/model_meta.json` records dataset, size, detection and counting metrics, and the skin-tone limitation. It is shown in the app.

## 5. Medical Device Regulation (EU) 2017/745: the main open risk

- Software qualifies as a medical device if its **intended purpose** is medical, for example diagnosis, monitoring or treatment of a disease (MDCG 2019-11). Acne is a disease.
- Skinova is framed as cosmetic coaching: it never diagnoses, recommends only cosmetic products, and refers anything medical to a doctor.
- However, grading acne severity and monitoring it over time is close to "monitoring a disease". A regulator could qualify it as medical device software (likely Class IIa under Rule 11), which would also make the detector high-risk under the AI Act.
- **Action before launch:** get a formal qualification opinion. Either keep wording and features strictly cosmetic (for example "visible blemishes" instead of "acne severity"), or plan for CE marking under the MDR.

## 6. Cosmetics rules

- **Cosmetics Regulation (EC) 1223/2009 and claims Regulation (EU) 655/2013:** product descriptions in `js/content.js` are taken from the brief and must be checked against substantiated La Roche-Posay claims for each market. No product is claimed to treat a disease.
- **Ingredient limits:** the actives table uses limits that the brief says are "from memory". Check each against CosIng and the current Annexes.
- **Medicinal products:** prescription actives are never recommended or adjusted by the app, only supported alongside a doctor's prescription.

## 7. Training data and licences

- **ACNE04** contains patients' face photos (health data). It is used only inside the training notebook under its academic-use licence and is never redistributed or bundled with the app. A product would need L'Oréal's own consented dataset and a training-data DPIA.
- **Ultralytics YOLOv8** is AGPL-3.0. This is acceptable for an open-source prototype; a commercial product needs a licence or a different detector.
- **onnxruntime-web** is MIT. Its licence is copied next to it at deploy time.

## 8. Hosting

GitHub Pages (GitHub, Inc., USA) serves the static files and, like any web host, receives visitors' IP addresses. GitHub is certified under the EU–US Data Privacy Framework (verify the current listing). A launched product should use EU hosting with a data processing agreement and an EU-located CDN, or ship as a store app.

## 9. Accessibility

Forms use real labels, radio groups and visible focus states, and the progress chart has a table view. A full EN 301 549 / WCAG 2.1 AA audit is still needed before launch (European Accessibility Act).

## 10. Before launch: checklist

- [ ] MDR qualification opinion (section 5).
- [ ] DPIA (GDPR Art. 35): large-scale health data, minors, AI.
- [ ] Name the controller and DPO in the privacy notice; set up a rights-request channel.
- [ ] If any server-side feature is added (sync, tele-dermatology sharing): processor agreements, EU hosting, encryption, a new consent purpose.
- [ ] Verify cosmetic claims and Annex limits per market.
- [ ] Use consented, skin-tone-balanced training data; report detector accuracy per skin-tone group with a maximum allowed gap.
- [ ] Replace AGPL components or license them.
- [ ] Accessibility audit.
