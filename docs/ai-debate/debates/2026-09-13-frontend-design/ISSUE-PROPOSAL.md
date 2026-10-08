# [AI-PROPOSAL] Design system & front-end UI/UX for all JayeoneOS apps

> GitHub-ready issue body (template `docs/ai-debate/TEMPLATES.md` §A).
> Local file per protocol Path A (P6: the record is the file until a write PAT exists).
> **Label:** `ai/proposed` → `ai/debating` on first skeptic turn.

## Proposal

**Proposer (AI + role):** Kimi (K) · Proposer, wearing product-design + front-end-architecture hats
**Class:** feature (design system + UI/UX for 4 user-facing surfaces)
**Cost estimate:** ~24–32 agent-hours across 6 deliverables; **3 decision-sentences** needed from the human owner (D-A, D-B, D-C below). Zero backend changes. No migrations.

### Surfaces in scope

| App | Stack | Audience |
|---|---|---|
| `apps/JayeoneOS-Native` | React 19 + Capacitor Android + Tailwind 4 (`@theme` tokens) + i18next | **Telugu-speaking semi-literate farmers** (primary users) |
| `apps/JayeoneOS-Customer` | React 19 + Vite + Tailwind 4 (`:root` CSS vars) + Outfit font | Buyers / customers (Indian, mixed literacy) |
| `apps/triaiiag-web` | Next.js 15 + Tailwind | Developers / API customers / business (literate, English) |
| `apps/simu` | TS simulation engine (no real UI) | internal — out of design scope |

Out of scope: `os-gateway`, `ai-api-gateway`, `shared-logic` (backend). Designs must not change any API contract.

## Claims (each with evidence + falsifier)

| # | Claim | Evidence (path / cmd / URL) | Falsifier |
|---|-------|------------------------------|-----------|
| C-1 | The two user-facing apps today use **inconsistent, hand-rolled token systems** — Customer defines stone/emerald via `:root` CSS vars; Native defines emerald/ink/cream via Tailwind `@theme`. There is no shared source of truth. | `apps/JayeoneOS-Customer/src/index.css:7-16` (`--bg-stone`, `--emerald-600`…); `apps/JayeoneOS-Native/src/index.css:10-29` (`@theme { --color-emerald… }`) | A third file importing/deriving one app's tokens in the other app — `rg "import.*theme\|tokens" apps/JayeoneOS-Customer apps/JayeoneOS-Native --glob '*.css'` → expect 0 cross-app imports |
| C-2 | **Customer app cannot render Telugu**: its only UI font is Outfit (Latin-only). Native already declares `--font-telugu: 'Noto Sans Telugu'` but i18n ships only `teluguShellStrings` (partial coverage). | `apps/JayeoneOS-Customer/src/index.css:2-4` (`@fontsource/outfit` 400/600/800 — Latin subset); `apps/JayeoneOS-Native/src/index.css:33`; `apps/JayeoneOS-Native/src/i18n/index.ts:6` | `@fontsource/outfit` including a Telugu subset in its package (it does not — verify `ls apps/JayeoneOS-Customer/node_modules/@fontsource/outfit` for `*-telugu.css` files → expect none) |
| C-3 | The dominant product risk is **audience fit** (semi-literate farmers), not code correctness — per 15 rounds of audit. Design must therefore be icon+voice-first, Telugu-first, with redundant non-text channels (SMS fallback already exists: `apps/JayeoneOS-Native/src/lib/sms-fallback.ts`). | `docs/ai-debate/HANDOFF-BRIEF.md` C-10 + §4 ("the most dangerous assumption is that users can read") | A falsifier is hard for a judgment claim — treat as Medium confidence; the 5-farmer usability session (brief §4, E3) is the empirical test |
| C-4 | A **single token package** (`@jayeone/design-tokens`: JSON tokens + Tailwind 4 `@theme` CSS output, built with Style Dictionary — the standard OSS pipeline) can serve all 3 front-ends without ejecting any app's build. | Tailwind 4 supports `@theme` from an imported CSS file; Vite/Next both consume plain CSS; Style Dictionary is the industry-standard token compiler (P11: standard tool wins) | A proof-of-concept build in which one token change propagates to all three apps' CSS — PoC is part of deliverable D-1; if PoC fails, claim fails and design falls back to per-app synced token files |
| C-5 | **Money surfaces are the highest-risk design problem** and depend on unresolved business decisions D-1 (payout creation rule) and D-2 (manual vs RazorpayX disbursement). Designing money dialogs before D-1/D-2 lands risks rework. | `docs/ai-debate/HANDOFF-BRIEF.md` §2.5 (D-1, D-2 open); R15 ND-2 (payouts empty-by-construction) | A merged D-1/D-2 decision before design starts — then re-sequence freely |
| C-6 | The right **chess order** is: Opening = tokens+typography+IA map (unblocks all) → Middlegame = money-critical flows (checkout, escrow status, dispute, payout visibility) → Endgame = marketing site + polish + usability session. | Dependency analysis: every screen consumes tokens (C-1); money flows depend on D-1/D-2 (C-5); triaiiag-web is independent and lowest user-risk | Skeptic demonstrating a cheaper order that still unblocks everything, with per-deliverable dependency edges |

## Tripwires this ships (design-falsifiability equivalents of fail-on-pristine)

- **T-1 Token convergence:** script `scripts/design/token-check.mjs` asserts the brand hex values compiled into Customer, Native, and triaiiag-web CSS all equal the values in `design-tokens.json`. Baseline today: FAIL (C-1). With deliverable D-1: PASS.
- **T-2 Contrast:** script asserts every text/background pair in the token set meets WCAG AA ≥4.5:1 (body) / ≥3:1 (large text), with an AAA ≥7:1 target tier for primary reading surfaces. Fails on any non-conforming pair.
- **T-3 Touch targets:** stylelint (or AST script) asserting all interactive elements in Native + Customer are ≥48×48 CSS-px equivalent. Baseline today: unknown → script doubles as the inventory.
- **T-4 Telugu coverage:** build check that the user-facing font stack resolves a Telugu codepoint (e.g., U+0C05 అ) — fails today in Customer app (C-2), passes after D-2.
- **T-5 i18n coverage:** script measuring % of UI string keys with Telugu translations, compared to today's baseline (`teluguShellStrings` only). Exit criterion ≥95% of money-flow strings.

## Landing plan (zero-pollution)

- **Pathspecs:** `design/` (new top-level dir: tokens, specs, prototypes), `apps/*/src/**` only where tokens/fonts/i18n are wired (D-1, D-2), `scripts/design/**` (tripwires), `docs/design/**` (design-system doc). No edits under `apps/os-gateway`, `supabase/`, `scratch/`.
- **Staged-set assertion:** each deliverable is its own commit with an explicit file list in the commit body; `git diff --name-only HEAD~1` output pasted into the PR body (template C).
- **Secrets:** none involved; stdin/env rule moot but honored (P9).

## Rollback (one command)

`git revert <range of design commits> && git push origin main` — design work is additive files + additive CSS; revert restores prior token sources. Prototypes under `design/prototypes/` are untracked-by-app pure HTML/CSS/JS: rollback = `rm -rf design/prototypes`.

## Deliverables (what the 24–32 hours produce)

| ID | Deliverable | Serves claims |
|---|---|---|
| D-1 | `design/tokens/design-tokens.json` + Style Dictionary build + PoC wired into all 3 apps (T-1) | C-1, C-4 |
| D-2 | Typography system: Noto Sans Telugu primary for Native + Customer; Outfit demoted to numerals/Latin accents & marketing site only (T-2, T-4) | C-2 |
| D-3 | IA map + wireframes (low-fi, code-drawn) for Native 13 screens + Customer flows (browse→cart→checkout→escrow→dispute) | C-3, C-6 |
| D-4 | Money-dialog pattern library (escrow status, payout visibility, dispute) — designed as **decision-agnostic shells** pending D-1/D-2 | C-5 |
| D-5 | Clickable HTML/CSS/JS prototypes for the 3 highest-risk flows (checkout, escrow tracking, dispute) | C-3 |
| D-6 | `docs/design/DESIGN-SYSTEM.md` + tripwire scripts T-1..T-5 wired into CI sketch | C-4 |

## Decisions needed from the human (one sentence each)

- **D-A:** Approve code (`design-tokens.json`) as the single source of truth, with Figma (if used) as a mirror — yes/no?
- **D-B:** Brand palette authority — keep today's de-facto emerald/cream/stone (both apps converge on it), owner confirms no new brand colors wanted?
- **D-C:** Confirm scope split: this design round covers Native + Customer + triaiiag-web; `os-gateway` admin/arbiter dashboards deferred to a follow-up proposal?

## Checklist for APPROVED

- [ ] Claims enumerated with falsifiers
- [ ] Skeptic turn landed (≥1 substantive objection, or "no objection after checking X,Y,Z" with repo paths)
- [ ] Cost stated
- [ ] Tripwires named (T-1..T-5)
- [ ] Landing plan + staged-set stated
- [ ] Rollback stated
- [ ] If debate ends unanimously PASS: human random-audit of one claim (P5(c))
