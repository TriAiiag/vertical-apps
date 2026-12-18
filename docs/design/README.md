# Design system (proposal)

**Status: PROPOSAL, not adopted.** Risk tier T1/T2: documentation plus one dependency-free script. No app code, schema, dependency, workflow or lockfile is changed by the PR that adds this folder. Discussion: issue #103.

| Path | What it is |
|---|---|
| [`DESIGN-SYSTEM.md`](DESIGN-SYSTEM.md) | The full specification: architecture, tokens, components and states, web and Android rules, accessibility and rural-user standards, notification and feedback architecture, AI/analytics/map/dataviz standards, rollout, acceptance gates, adversarial assessment, and the visual review of the demo video (section 14) |
| [`tokens/tokens.dtcg.json`](tokens/tokens.dtcg.json) | Token source in the W3C Design Tokens (DTCG) format. Option A: white label on emerald-700 |
| [`tokens/option-b/`](tokens/option-b/) | The same set with Option B: dark label on emerald-500 (recommended after the video review, decision D1) |
| `tokens/tokens.css`, `tokens/tailwind-theme.css` | **Generated** from the JSON. Do not edit by hand |
| [`../../scripts/design/check-tokens.mjs`](../../scripts/design/check-tokens.mjs) | Dependency-free checker and generator (Node 20+) |

## Commands

```bash
node scripts/design/check-tokens.mjs                  # check, then regenerate the CSS beside the JSON
node scripts/design/check-tokens.mjs --check          # check only; fail if committed CSS is stale (CI form)
node scripts/design/check-tokens.mjs --tokens docs/design/tokens/option-b/tokens.dtcg.json --check
TW3_ROOT=<dir with tailwindcss@3 installed> node scripts/design/check-tokens.mjs --check   # adds the provenance group
```

Expected: 0 failures. 326 checks without provenance (324 without `--check`); 370 with provenance (368 without `--check`).

## What it checks

- Every primitive colour equals Tailwind v3's published default palette (provenance; optional).
- 60 foreground/background pairs per theme meet their WCAG threshold (AAA for body text and money, AA for other text, 3:1 for controls and icons), for the default and the dark theme.
- Touch targets at least 48px with an 8px gap; no font size below 14px; Telugu line-height at least the measured font metric floor; no negative tracking for Telugu; the font stack contains the Telugu font.
- The committed CSS matches what the JSON generates (`--check`).

It does **not** check colour-vision-deficiency separation, real Telugu rendering on a device, or APCA contrast.

## Open decisions (owner)

D1 action colour (A or B), D2 Customer Telugu-first scope, D3 farmer session before freezing icons, D4 push priority, D5 status of `apps/triaiiag-web`, D6 remedy data source and confidence calibration owner, D7 server SMS for money events. See `DESIGN-SYSTEM.md` section 13.

## Adopting it

Adoption is a work order under `AGENTS.md` (post it to #103), not a merge side effect. Suggested first moves are the no-regret fixes in section 10, phase P0. The checker is not wired into CI yet; adding a workflow is a CODEOWNERS-protected change and is left to the owner.
