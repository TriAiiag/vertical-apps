# UI/UX Competitor Corpus Review — G1 Corpus Manifest

Per **Methodology Charter #66 (v0.3)**, Gate G1. Corpus: 721 third-party app screenshots
(1080x2400, captured 2026-09-16, single day) from the private Hugging Face dataset
`han-jisso/mobile-ui-competitor-screenshots`. **Zero image bytes are committed to this repo** —
every row references the dataset by `shot_id` + `sha256`. Licensing: analysis-only use.

## Artifacts

| File | Content |
|---|---|
| `MANIFEST.jsonl` | 721 rows, one per shot: `shot_id, sha256, bytes, w, h, phash, group, app, app_confidence, attribution_basis, is_dedup_drop, is_camera_photo, cluster` (cluster is a G3 field, null at G1) |
| `dedup-report.json` | pHash dedup: 27 exact-duplicate pairs, 52 near-duplicate pairs (Hamming <= 4), 49 multi-member clusters, **655 unique shots** of 721 (66 drops flagged `is_dedup_drop`) |
| `apps-metadata.json` | Per-app S2 fields: Play Store `last_updated`, `downloads`, rating, reviews, developer, package id, `s2_status`, attribution evidence |
| `calibration-sample.jsonl` | Stratified 60-shot sample for the G2 dual-coder calibration (seed 20260916, largest-remainder allocation across capture groups, big groups first, unique shots only, camera photos excluded) |
| `pii-scan-report.json` | A1 Evidence-Steward scan result over all artifacts (0 hits; adjudication of 6 hex-substring false positives recorded inline) |

## Attribution method (G1)

Attribution was treated as a task, not a given (the parquet has no labels). Three evidence
classes, strongest first:

1. **System permission dialogs naming the requesting app** ("Allow `<app>` to ..."). Two
   filename-hash groups turned out to be *dialog pseudo-groups* (system-owned windows spanning
   multiple apps); every such shot carries a **per-shot** app label from its dialog text.
2. **Timeline cross-reference**: dialog timestamps fall inside specific capture-session
   windows, confirming the session's app (9 of 16 app-sessions confirmed this way).
3. **Visible branding** (splash text, logos, legal self-reference, nav labels) via VLM probes,
   2+ per session group, cross-checked against Play Store listings.

Capture-session facts: 16 app-attributed session groups + 2 dialog pseudo-groups + 2 camera
photos (which are *photos of other phones' screens*, flagged `is_camera_photo`).

**Caveat recorded:** the filename hash suffix groups windows, not strictly apps — onboarding
welcome screens can hash differently from main app windows (observed once). Attribution
therefore rests on the evidence classes above, never on the hash alone.

## S2 dead-app filter (skeptic stricture, charter v0.3)

Per-app Play Store `last_updated` + `downloads` recorded in `apps-metadata.json`
(fetched 2026-09-17, `hl=en&gl=IN`). Provisional classification rubric (R4, debatable):

- **pattern-eligible** ⇔ last updated within 12 months of capture AND >= 100K downloads
- **observation-only** otherwise — their shots contribute observations, not adopted patterns

Result: 11 pattern-eligible apps; **observation-only: Soul Organic (last updated May 2024 —
dead app), AgroAI (10K+ downloads, 38 total reviews — also fails the S3/L6 >= 50-review
minimum), Plant Identifier (Play listing unresolved), Qwen Studio (not a Play app),
Crop Doctor (photo-of-screen)**.

## G1 acceptance criteria (charter section 4)

| Criterion | Result |
|---|---|
| 721/721 rows | **721** |
| pHash dedup report | 27 exact + 52 near dup pairs; 655 unique |
| Attribution + confidence | 16 apps; per-shot labels for all 14 dialog-pseudo-group shots; confidence field per row |
| Unknown-app <= 10% | **4/655 = 0.61%** (1 cart screen, 1 WhatsApp opt-in dialog, 1 phone-sharing dialog, 1 photo-of-screen) |
| S2 fields (last_updated + download_count) | 12 packages fetched live; 5 rows n/a with reasons (see apps-metadata.json) |
| MANIFEST committed, zero image bytes | This PR — text artifacts only |

## Corrections vs earlier drafts (honesty record)

- r56 draft label `Kisan` (119 shots) -> **AgriBegri Kisan Krishi** (legal self-reference
  "AgriBegri does not offer warranties", Kisan Vani nav, Har Din Sasta campaign, Play match).
- r56 draft label `KisanDiary` (16 shots) -> **FarmerChat** (Digital Green; permission dialog
  at 10:45:41 inside session window; "What are farmers asking today?" feed).
- r56 draft label `AgroIA` -> **AgroAI** (Play listing `com.agroia.app`, "AgroAI - Plant Diagnosis").
- r56 draft label `Bayer` -> **Bayer FarmRise** (`com.climate.farmrise`).
- Khatabook package disambiguated: `com.vaibhavkalpe.android.khatabook` (50M+) is the genuine
  listing; `com.khatabook.split.khatabook` is a 10-download knockoff.
- The 2 `IMG_*` camera photos are **photos of other phones' screens** (meta-captures), not
  in-app captures: one shows a "Crop Doctor" app, one an unidentified agri e-commerce app.
- Issue #65's pilot per-app descriptions inherit these corrections at its G2/G3 re-validation.

## Known limitations

- **Plant Identifier** (36 unique shots): self-named "Plant Identifier" V.1.0.15, UI closely
  resembles PictureThis; developer name not visible in any probed screen (4 probes); exact
  Play listing unresolved among lookalikes -> S2 n/a, observation-only. If the skeptic can pin
  the listing, the row set upgrades to eligible on a one-line re-label.
- Attribution is session-group-level for app-window groups (screenshots inherit the session's
  app); per-shot only where evidence demands it (dialog pseudo-groups, camera photos).
- Single-day corpus: all findings are scoped "as of 2026-09-16" (charter OQ5/L6 note).
