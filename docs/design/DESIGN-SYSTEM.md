# Jayeone OS Design System: Cross-Platform Architecture, Standards and Rollout

> **Status: PROPOSAL, not adopted.** Risk tier T1/T2 (new documentation and one dependency-free script; no runtime, schema, or dependency change). Seven owner decisions (D1 to D7, section 13) are open. Nothing here is binding until the human owner accepts it. Evidence classes follow `AGENTS.md` section 10; this document's own labels are defined in section 0.
>
> *Independent design-architecture review, 15 December 2026 (video section added later). Evidence base: `TriAiiag/vertical-apps` at `5f76fe5` (11 Dec 2026), the standalone website repo, official sources, and executable checks run for this review. Author: Claude (Anthropic), advisory, not an assigned seat. Discussion thread: issue #103.*

## 0. Scope, evidence base and limits

**What was supplied.** The request referred to screenshots, requirements, a frontend architecture assessment and design research. **No screenshots or assessment document were attached to the original request**, so none are evaluated in sections 1 to 13. A demo video was supplied afterwards and is evaluated in section 14. I worked from the public repository code, the research files inside it, official sources, and checks I ran myself.

**What I did not use.** The repo's competitor corpus (721 third-party screenshots in a private dataset, analysis-only licence, zero image bytes committed) is not available to me, and `docs/research/competitive_analysis.md` is itself marked *DRAFT HYPOTHESIS*. I treat it as a hypothesis, and nothing here copies competitor UI.

**What I could not do.** I have not run the apps on a device, run a screen reader, run Lighthouse, or observed farmers. Every UI claim below comes from code, computed values, the demo video (section 14), or official documents. Visual-design judgments about layout and imagery beyond what the video shows are out of scope.

**Labels used throughout**

| Label | Meaning |
|---|---|
| **[E]** | Evidence: verified in code, by a command I ran, or in an official source |
| **[P]** | Proposal: my design recommendation, not a fact |
| **[U]** | Unverified: plausible, but I could not confirm it |

**Executable artefacts in this repo**

| Path | Purpose |
|---|---|
| `docs/design/tokens/tokens.dtcg.json` | Token source (W3C DTCG format), Option A |
| `docs/design/tokens/tokens.css`, `tailwind-theme.css` | Generated from the JSON; do not edit |
| `docs/design/tokens/option-b/` | The same set with Option B for the primary action (decision D1) |
| `scripts/design/check-tokens.mjs` | Dependency-free checker and generator |

Run `node scripts/design/check-tokens.mjs` (add `--check` to fail on stale generated files, `--tokens <file>` for Option B). With the optional Tailwind v3 provenance check (`TW3_ROOT`) it runs **368 checks, 0 failures** (370 with `--check`; 324 and 326 without provenance), and it fails correctly under mutation (section 4.9).

---

## 1. Executive summary

**Eight findings that shape everything else**

1. **The apps already share a stack, so no rewrite is needed.** React 19 and Tailwind 4 are used in all four frontends. [E]
2. **Nothing is shared today.** The root `package.json` declares `packages/*` workspaces but the directory does not exist. None of the September design proposal's deliverables (`design/`, `docs/design/`, `scripts/design/`, a token package) were present before this proposal. [E]
3. **The "brand palette" is Tailwind's default emerald and stone.** 12 of 12 hex values tested are identical to Tailwind v3's published palette. There is no bespoke identity to protect, but there are three unrelated palettes across products. [E]
4. **Primary actions fail WCAG.** The farmer app's primary button is white on `#10b981` at **2.54:1** and its green Telugu labels are **2.43:1**. Both fail even the 3:1 large-text threshold. [E, computed]
5. **Type is too small for the audience.** 179 arbitrary 9 to 13px text usages plus 31 `text-xs` (12px), against 42 usages at base size or larger. Button labels are 10px and 12px. [E]
6. **Telugu is half-built.** The font is referenced on at least five screens but never bundled. The Customer app has no Telugu font, content or i18n library. The Telugu font subset contains no digits, Latin letters or rupee sign, so money figures render in whatever fallback font the phone has. [E, measured]
7. **The feedback layer barely exists in the farmer and customer apps.** No toast, no push plugin, no notification permission, no hardware-back handling. The "SMS fallback" the earlier debate relied on is not a notification channel at all. [E]
8. **Some styles are silently missing.** Five colour utilities used in components have no theme definition; Tailwind 4.3.5 emits no CSS for them (tested). [E]

**Recommendation in one paragraph.** Fix the no-regret defects first (days of work), then add a small token package that is CSS-first with the DTCG JSON as the specification (delivered and tested). Then extract Native's existing primitives into a shared `packages/ui`. Keep Capacitor, Tailwind 4, Radix and lucide. Do **not** adopt a Material component library, Storybook, Style Dictionary or a framework rewrite. Gate quality with tools the repo already has (axe-core, Playwright, Lighthouse CI, ESLint a11y) plus four small custom checks. All of this is **$0** in licences. [P]

**Decisions needed from the owner**

| # | Decision | Why it matters |
|---|---|---|
| D1 | Action colour: darken the *action* shade to emerald-700 (`#047857`), or keep emerald-500 and switch the label to dark text? | Option A (white on emerald-700) is 5.48:1. Option B (dark text on today's emerald-500) is 6.89:1 and keeps the current look. Both pass the checker (section 12.1). After the demo video I recommend B (section 14.4): the storefront checkout button already uses it |
| D2 | Is the Customer app in scope for Telugu-first? | It currently cannot render Telugu or switch language |
| D3 | Run a small farmer session before wireframing, or accept the risk knowingly? | The rural-UX turn in the repo's own debate argued this; I partly agree (section 10) |
| D4 | Is push notification a near-term priority? | It needs a plugin, a manifest permission and a server path (section 8) |
| D5 | Is `apps/triaiiag-web` (dark, blue) legacy now that a standalone corporate site exists? | Decides whether a third theme is maintained at all |

---

## 2. Evidence: the current state

### 2.1 Findings

| ID | Finding | Source | Label |
|---|---|---|---|
| E1 | Four frontends on one stack: Native (Capacitor 8 + Vite), Customer (Vite), os-gateway and triaiiag-web (Next 15); all React 19 and Tailwind 4 | each `package.json` | [E] |
| E2 | No shared token or UI package; `packages/` missing; none of the September proposal's deliverables landed | `ls` at `5f76fe5` | [E] |
| E3 | Three unrelated palettes: farmer apps (emerald, stone, cream), `apps/triaiiag-web` (dark `#030712`, blue `#3b82f6`), corporate website (paper, forest, teal, clay) | `index.css` x2, `globals.css` x2, website repo | [E] |
| E4 | Farmer palette equals Tailwind v3 defaults: 12 of 12 hexes identical | `tailwindcss@3.4.17` colours | [E] |
| E5 | Contrast failures in live styles (table 2.2) | computed | [E] |
| E6 | Native references colour utilities with no theme entry: `gold` (2 uses), `gold-light` (1), `amber-dark` (8), `cream-300` (1), `border` as a colour (18). Tailwind 4.3.5 generates nothing for them | grep, compile test | [E] |
| E7 | Small text: 179 arbitrary 9 to 13px usages (9px: 46, 10px: 90, 11px: 38, 12px: 3, 13px: 2) plus 31 `text-xs` vs 42 at base or larger | grep of Native `src` | [E] |
| E8 | Touch targets: Button `md` is roughly 36 to 40px tall, `sm` roughly 25 to 29px (padding is set by both `.btn` and utility classes; computed, not measured). Hero camera 56px, bottom nav 72px | `Button.tsx`, `index.css`, `BottomNav.tsx` | [E derived] |
| E9 | `font-telugu` is used on 5+ screens but Noto Sans Telugu is not bundled: no fontsource dependency, `public/` holds only `vite.svg`. Customer has no Telugu font, content or i18n library; plan docs exist in `docs/i18n/` | grep, `package.json` | [E] |
| E10 | Font facts, measured: Noto Sans Telugu woff2 is 35.8 KB (400), 39.5 KB (600), 37.4 KB (700), 124 KB variable; licence OFL-1.1. The Telugu subset has **no ASCII digits, Latin or rupee sign**. Line metrics: hhea 1.352, Windows 1.478 | `fontTools` on fontsource files | [E] |
| E11 | Customer headings use `letter-spacing: -0.025em`, buttons use `transition: all 0.3s`, cards lift on hover; reduced-motion is handled in 1 place in Native and 0 in Customer | `index.css`, grep | [E] |
| E12 | Feedback: no toast or snackbar in Native or Customer (`react-hot-toast` only in os-gateway); no push plugin in Native; manifest has no `POST_NOTIFICATIONS`; an `fcm_tokens` migration exists server-side | `package.json`, manifest | [E] |
| E13 | `sms-fallback.ts` hands harvest data from farmer to gateway through the OS share sheet (`navigator.share` of a base64 payload). It is **not** a notification channel | `sms-fallback.ts` | [E] |
| E14 | Bottom nav labels and aria-labels are hard-coded English (Home, Mausam, Chaupal, Khatabook, Check Crop); the hero camera button has no visible label. No hardware-back handling (only `appStateChange` listeners) | `BottomNav.tsx`, grep | [E] |
| E15 | Android: minSdk 24, targetSdk 36; no `safe-area` or `viewport-fit=cover` anywhere; `.phone-shell` caps width at 480px. Behaviour on-device is untested | `variables.gradle`, `index.html` | [E]; effect [U] |
| E16 | Positives: Native `Modal` wraps Radix Dialog (focus trap, Esc, scroll lock, focus restore); 34 `aria-*` attributes in Native; axe-core Playwright and Lighthouse CI exist in os-gateway; `.agents/ux-state-matrix.md` defines 7 network states and form states; offline hooks and a vault exist | repo | [E] |
| E17 | Maps: no basemap or tile code; a schematic farm map exists in the storefront (section 14). Charts: `recharts` in os-gateway admin only. The GPS roadmap defers map UI to Phase 3+ | grep, `docs/gps-feature-roadmap.md` | [E] |

Accessibility signal counts are crude greps, not audits: Native has 34 aria attributes, 8 `role=`, 0 `sr-only`; Customer has 2 aria attributes, 3 `role=`, 17 `focus-visible` and no `lang`; os-gateway has 21 aria attributes and 3 `sr-only`.

### 2.2 Contrast of the live palette (computed with the WCAG formula)

| Live style | Ratio | Verdict |
|---|---|---|
| Native primary button: white on `#10b981` | **2.54:1** | Fails everything |
| Native Telugu labels: `text-emerald` `#10b981` on `#fafaf9` | **2.43:1** | Fails everything |
| Customer stone-400 `#A8A29E` text on `#FAFAF9` | **2.41:1** | Fails everything |
| Native amber button: white on `#f59e0b` | **2.15:1** | Fails everything |
| Customer primary button: white on `#059669` | 3.77:1 | Large text and UI only; fails for normal text |
| Native danger button: white on `#ef4444` | 3.76:1 | Large text and UI only |
| triaiiag-web: white on blue `#3b82f6` | 3.68:1 | Large text and UI only |
| Native `ink-muted` `#737373` on `#fafaf9` | 4.54:1 | Passes narrowly |
| Native ink `#1a1a1a` on `#fafaf9` | 16.66:1 | Passes AAA |

The September debate withdrew the contrast objection as a "floor, not a ceiling" and its tripwire T-2 assumed the palette passed. **It does not.** The primary action of the primary app is the worst offender.

### 2.3 Status of the September design debate

The repo contains a proposal (`ISSUE-PROPOSAL.md`) and two challenge turns (rural-UX advocate, skeptic). Their evidence was largely sound; some premises need correcting.

| Claim | Status after checking today's code |
|---|---|
| C-1 tokens diverge, no shared source | **Still true**, and wider: there are three palettes, not two. The skeptic was right that forcing identical hex values across products would be an error |
| C-2 Customer cannot render Telugu | **Confirmed and extended**: Native also never bundles the font (E9) |
| C-3 "SMS fallback already provides a non-reading channel for money events" | **Corrected**: the code is a farmer-to-gateway share-sheet handoff, not a notification path (E13). No verified non-text money channel exists |
| C-4 Style Dictionary pipeline | **Revise**: every consumer is a CSS or Tailwind consumer (the Android app is a WebView), so a multi-platform compiler is unnecessary today. A 123-line, dependency-free generator is delivered instead (section 4) |
| C-5 money surfaces are highest risk and depend on D-1/D-2 | **Stands**; the status of those business decisions is [U] |
| C-6 sequencing | **Partly revised**: no-regret fixes need no research; wireframes do (section 10) |
| T-3 "stylelint or AST script" for touch targets | **Revise**: axe-core 4.11 already ships a `target-size` rule (WCAG 2.5.8, 24px); add one small Playwright check for the stricter 48px floor |
| Cost 24 to 32 agent-hours | The skeptic's objection stands: it excluded owner review, translation and device testing |

---

## 3. Cross-platform design architecture

### 3.1 Principles

| # | Principle | Consequence |
|---|---|---|
| P1 | **Tap-first; voice, audio and icons enhance, never gate** | Every task completes with taps alone. Speech recognition quality on cheap devices in noise is unvalidated in this repo, so it cannot be a dependency |
| P2 | **Numeracy-first money** | Large digits, ₹ always adjacent to the number, amount read-back before confirmation |
| P3 | **Telugu-first and script-aware** | Font bundled, line-height floors, no negative tracking, digits specified explicitly |
| P4 | **Every asynchronous surface implements every state** | Reuse the repo's existing 7-state and form-state templates; add offline, stale and permission states |
| P5 | **Outdoor legibility** | AAA (7:1) for body text and money; AA is the floor everywhere |
| P6 | **Offline-honest** | Always show whether data is saved, queued, synced or stale |
| P7 | **Components consume semantic tokens only** | No hex values and no raw palette steps in components |
| P8 | **Reuse before build** | Extend Radix, lucide, Tailwind 4, axe and Lighthouse CI before adding anything |

### 3.2 Layers

| Layer | Contents | Where it lives |
|---|---|---|
| L0 Primitive tokens | Raw palette, scales | `docs/design/tokens/` (later `packages/design-tokens`) |
| L1 Semantic tokens and themes | Meaning: `surface-canvas`, `action-primary-bg`, `feedback-danger-fg`... | same |
| L2 Primitives | Button, Field, Modal, Badge, Card, Toast, Banner... | `packages/ui` (phase 2), extracted from Native |
| L3 Patterns | Feedback system, MoneyAmount, AI result card, offline indicator, permission rationale | `packages/ui` |
| L4 App shells | Native phone shell and bottom nav; Customer storefront shell; Console admin shell | each app |
| L5 Content | i18n keys, icon map, copy | each app plus shared key conventions |

### 3.3 Themes

| Theme | Used by | Notes |
|---|---|---|
| `field` (default, light) | Native, the Vite Customer app, console in light mode | Outdoor-legible; the only theme farmers see |
| `console-dark` (`data-theme`) | os-gateway admin **and the customer storefront** (dark by default, with a toggle: section 14) | Rename to `dark` at adoption |
| `corporate` (reference only) | Standalone website repo | Kept out of the apps; palette values recorded in `ref.corporate` |

Do **not** force one palette across all products. If D5 says `apps/triaiiag-web` is legacy, it needs no theme at all.

### 3.4 Package layout and consumption

Until the owner adopts this proposal, the files live under `docs/design/tokens/` and `scripts/design/`. If adopted, the proposed layout is:

```
packages/design-tokens/   tokens.dtcg.json (source), tokens.css + tailwind-theme.css (generated), check-tokens.mjs
packages/ui/              phase 2: components extracted from Native, tested with the same states
apps/*                    after @import "tailwindcss", add:
                            @import "@jayeone/design-tokens/tokens.css";
                            @import "@jayeone/design-tokens/tailwind-theme.css";
```

The monorepo already declares `packages/*` workspaces, so this needs no new tooling (a new workspace package does require a lockfile update, which is why this PR does not add one). Tailwind 4 compiled the generated files without changes (tested on 4.3.5; utilities such as `bg-action-primary-bg`, `text-content-muted`, `border-line-control`, `shadow-elev-1`, `ease-standard` all generate, wired through `@theme inline` so the dark override works at runtime).

### 3.5 Governance

- A token change is a pull request that must keep the checker green. Contrast regressions cannot merge.
- Semantic names are the public API. Primitives can change; semantic names are deprecated, never silently renamed.
- One lockfile, one version of the token package. The September debate reported version drift on `@jayeone/shared-logic` between apps (Customer `*`, Native pinned); I did not re-verify that, but the rule costs nothing.

### 3.6 What I deliberately do not recommend

| Not adopted | Reason |
|---|---|
| A Material component library | The Android app is a Capacitor WebView; it would be a rewrite and would fight Tailwind. Adopt Material's *metrics* (48dp targets, window size classes), not its components |
| Style Dictionary and a multi-platform token pipeline | No non-CSS consumer exists. Revisit only if a Figma plugin, Kotlin or Swift consumer appears |
| Storybook | New dependency tree for a small team. Use a dev-only gallery route that renders every component in every state, which doubles as the axe test target |
| Four or five themes | Two (plus a reference set) match real usage |
| CSS-in-JS or a Tailwind plugin | Plain CSS variables plus `@theme inline` already work |
| Rewriting any app | Not needed; migration is a class rename map (section 4.8) |

---

## 4. Design-token specification

The specification is `docs/design/tokens/tokens.dtcg.json` (W3C Design Tokens format, tool-agnostic). `tokens.css` and `tailwind-theme.css` are generated from it by `scripts/design/check-tokens.mjs`. Everything below is what that file contains, and the numbers are the checker's own.

### 4.1 Rules

- **Two tiers.** Primitive tokens (raw palette and scales) are never used in components. Components use **semantic** tokens only (P7). Enforce with a grep gate: no `#hex`, `emerald-`, `stone-` or `text-[Npx]` in component source. [P]
- **Naming:** `group-role[-state]`. CSS variable `--jy-<group>-<role>`. Tailwind utility is derived automatically: `bg-action-primary-bg`, `text-content-muted`, `border-line-control`, `bg-surface-canvas`, `shadow-elev-2`, `text-money-lg`, `ease-standard`. The groups were renamed from `text` and `border` to `content` and `line` after the first compile produced `text-text-muted` and `border-border-subtle`.
- **Provenance.** All 44 primitive colours equal Tailwind v3 default palette values (checked against the published package). Nothing is invented.

### 4.2 Colour

**Primitives:** stone 50 to 950, emerald 50 to 950, amber, red, blue (selected steps), violet 700, white. Emerald 500/600/700 and stone 50/100/200/400/800/900 are the values the farmer apps already use.

**Semantic tokens, field theme (default) and console-dark.** Ratios are WCAG contrast computed by the checker.

| Token | Field value | Dark value | Use | Field / dark ratio |
|---|---|---|---|---|
| `surface-canvas` | stone-50 `#fafaf9` | stone-950 `#0c0a09` | Page background | n/a |
| `surface-raised` | white | stone-900 `#1c1917` | Cards, sheets | n/a |
| `surface-sunken` | stone-100 | stone-950 | Wells, inputs | n/a |
| `content-primary` | stone-900 | stone-50 | Body text, headings | 16.74 / 18.92 on canvas |
| `content-secondary` | stone-700 | stone-300 | Supporting text | 9.84 / 13.26 |
| `content-muted` | stone-600 | stone-400 | Hints, captions | 7.30 / 7.83 |
| `content-link`, `content-brand` | emerald-800 `#065f46` | emerald-400 | Links, brand text | 7.68 / 9.10 on raised |
| `content-money` | stone-900 | stone-50 | All money digits | 17.49 / 16.74 on raised |
| `content-money-positive` / `-negative` | emerald-800 / red-700 | emerald-400 / red-400 | Credit and debit | 7.68 and 6.47 on raised |
| `line-subtle` | stone-200 | stone-800 | Decorative dividers only | not required |
| `line-control` | stone-500 `#78716c` | stone-500 | Input, checkbox, outline boundaries | 4.80 / 3.65 on raised |
| `line-focus` | stone-900 | stone-50 | Focus ring | 3:1 asserted on all surfaces |
| `action-primary-bg` / `-fg` | emerald-700 `#047857` / white (Option A) | emerald-500 / stone-950 | Primary button | **5.48** / 7.79 |
| `action-primary-bg-hover` / `-active` | emerald-800 / emerald-900 | emerald-400 / emerald-300 | States | 7.68, 9.72 |
| `action-secondary-*` | white fill, emerald-700 border, emerald-800 label | stone-900 fill, emerald-400 border | Outline button | 7.68 label, 5.48 border |
| `action-danger-bg` / `-fg` | red-700 / white | red-700 / white | Destructive | 6.47 |
| `action-caution-bg` / `-fg` | amber-500 / **stone-900** | amber-400 / stone-950 | Warning action | 8.14 |
| `feedback-{success,warning,danger,info}-bg/fg/icon` | tinted 50 fill, 900 text, 700 icon | 950 fill, 50 text, 400 icon | Notifications, banners, inline alerts | text 8.75 to 9.52; icons 4.84 to 6.16 |
| `dataviz-cat-1` to `cat-6` | emerald-700, blue-700, amber-700, red-700, violet-700, stone-600 | the 400-step equivalents | Chart series | 5.02 to 7.63 on raised |
| `scrim` | stone-900 at 50% | same | Modal backdrop | n/a |

**Colour rules**

1. The brand hue stays emerald. The **action** shade either moves from emerald-500 to emerald-700 (Option A, as shipped in `tokens/`, because white on emerald-500 is 2.54:1), or keeps emerald-500 and switches the label to dark stone-900 text at 6.89:1 (Option B, in `tokens/option-b/`; section 14.4). Emerald-500 may remain on large decorative fills that carry no information. [P, decision D1]
2. **Never white text on amber** (2.15:1). Caution surfaces use dark text.
3. **Never colour alone.** Every status carries an icon and a word. Active navigation uses icon, label and an indicator shape.
4. Disabled controls are exempt from contrast (WCAG 1.4.3 exception for inactive components) but must also say why they are unavailable in text, not only look faded.
5. `line-subtle` must never be the only boundary of an input. Inputs use `line-control` (WCAG 1.4.11 needs 3:1).
6. The farmer apps stay **light** in the field theme. Outdoor sunlight and cheap panels argue against dark mode for farmers. Set `color-scheme: light` so Android WebView does not force-darken. [P; the force-dark behaviour is [U], test on device]
7. Corporate tokens (`ref.corporate`) are recorded but not consumed by apps.

### 4.3 Typography

| Token | Value | Notes |
|---|---|---|
| `font-family-sans` | `system-ui, "Noto Sans Telugu", -apple-system, "Segoe UI", Roboto, sans-serif` | Latin letters and digits from the system font; Telugu glyphs from the bundled font **before** any OS fallback |
| `font-family-display` | `Outfit, system-ui, "Noto Sans Telugu", sans-serif` | Customer web and marketing only |
| Sizes | caption 14px, body 16, body-lg 18, title 20, heading 24, display 32 | **Nothing below 14px** (checker enforces) |
| Money sizes | money 28, money-lg 36, money-xl 48 | Numeracy-first surfaces |
| Weights | 400, 600, 700 | Match the three subset files |
| Line height, Latin | body 1.5, tight 1.25 | |
| Line height, Telugu | body **1.7**, tight **1.5** | Floor from the measured Windows line metrics of 1.478 |
| Tracking | normal `0em`; `-0.01em` for Latin display only | Customer headings currently use `-0.025em`, which should not apply to Telugu |

**Telugu rules** (all evidence-backed unless marked)

- **Bundle the font.** Two static weights cost about 73 KB (400 at 35.8 KB, 700 at 37.4 KB); 600 adds 39.5 KB. The variable file is 124 KB, so static is cheaper. Licence OFL-1.1, so no cost. [E]
- **Specify digits explicitly.** The Telugu subset contains no ASCII digits, Latin or ₹, so "₹120" would render in the device fallback. The stack above puts the system font first for exactly this reason, and the `money-*` sizes should always be paired with `font-variant-numeric: tabular-nums`. [E for the gap, P for the fix]
- **Use Western Arabic digits with ₹ by default.** Whether farmers prefer Telugu numerals is [U] and belongs in the formative session.
- **Reset tracking for Telugu:** `:lang(te) { letter-spacing: normal; }` and never apply negative tracking, because it collides stacked conjuncts. [P]
- **Use rem, not px,** so Android font scaling reaches the text. Test at 200%. [P]

```css
/* in each app's CSS entry, after @import "tailwindcss" */
@import "@fontsource/noto-sans-telugu/telugu-400.css";
@import "@fontsource/noto-sans-telugu/telugu-700.css";   /* both set font-display: swap */
```

These two entry files exist in the package (checked). Adding `@fontsource/noto-sans-telugu` is a new dependency and must pass the repo's freshness, licence (ADR-0007) and audit gates (AGENTS.md section 9). Preload the 400 file in `index.html` so first paint is not a fallback glyph. [P]

### 4.4 Spacing and touch targets

- **Scale (4px base):** 0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 56, 64, 80.
- **Targets:** `target-min` **48px** for every tappable control, `target-comfortable` 56px, `target-critical` 64px for money confirmation and irreversible actions, and **8px minimum gap** between targets.
- **Why 48:** WCAG 2.2 SC 2.5.8 (AA) requires 24 by 24 CSS px, and SC 2.5.5 (AAA) asks for 44; Material guidance is 48dp. 48 satisfies all three. [E: W3C Understanding 2.5.8; Material figure via a secondary source]
- Targets may exceed the visible control: a 24px icon sits in a 48px hit area.

### 4.5 Elevation, border, radius, layering

| Group | Tokens |
|---|---|
| Elevation | `elev-0` none; `elev-1` the existing card shadow; `elev-2` the existing hero shadow; `elev-3` the existing Customer large shadow; `elev-4` modal. Use at most two levels on one screen |
| Border width | hairline 1px, thick 2px, focus 3px with a 2px offset |
| Radius | sm 8, md 12, lg 16, xl 24, full 9999. Cards use lg; farmer buttons stay pill (`full`) as today; Customer buttons use lg. Convergence is optional |
| Z-index | base 0, sticky 20, nav 40, overlay 50, modal 60, toast 70 (the existing nav value of 40 is preserved). Section 14.5 adds a `z-fab` at 30 |

### 4.6 Icons

- **One library, one version.** `lucide-react` is used in all four apps, but versions differ (`0.575` in three, `0.475` in triaiiag-web). Pin one. [E]
- **Sizes:** 16, 20, **24 default**, 32 for primary actions, 40 for hero. **Stroke:** 2 regular, 2.5 bold (the hero values already in use).
- **Icon plus label, always, for navigation and money.** The current hero camera button has no visible label and an English aria-label.
- **Icon-only is allowed only for universally learned glyphs** (close, back, mic, camera) and always carries a translated `aria-label`.
- **Icons are a learned language.** The repo's own rural-UX turn made this point: validate the money and status icons with real farmers before freezing a semantic icon map (`icon.order.paid`, `icon.escrow.held`...). [P]

### 4.7 Motion

| Token | Value |
|---|---|
| Durations | instant 0, fast 100ms, base 200ms, slow 300ms, pulse 1500ms (the existing 0.2s, 0.3s and 1.5s) |
| Easing | standard `cubic-bezier(0.4, 0, 0.2, 1)` (the existing curve), decelerate, accelerate |
| Reduced motion | `tokens.css` collapses every duration to 0.01ms under `prefers-reduced-motion: reduce` |

**Rules:** animate only `opacity` and `transform`; never `transition: all` (Customer uses it today); gate hover lifts behind `@media (hover: hover)` so touch devices do not get sticky states; no backdrop blur and no animated shadows on low-end devices; the live-status pulse stops under reduced motion; one 200ms confirmation motion for success, nothing decorative. `framer-motion` stays in Customer where it exists and is not added to Native. [P]

### 4.8 Migration map (a class rename, not a rewrite)

| Today | Replace with |
|---|---|
| `bg-emerald text-white`, `.btn-primary` | `bg-action-primary-bg text-action-primary-fg` |
| `hover:bg-emerald-dark` | `hover:bg-action-primary-bg-hover` |
| `text-emerald` (Telugu labels) | `text-content-brand` |
| `text-ink` / `text-ink-light` / `text-ink-muted` | `text-content-primary` / `-secondary` / `-muted` |
| `bg-cream` / `bg-cream-100` / `bg-cream-200` | `bg-surface-canvas` / `bg-surface-sunken` / `border-line-subtle` |
| `bg-alert-red text-white` | `bg-action-danger-bg text-action-danger-fg` |
| `bg-amber text-white` | `bg-action-caution-bg text-action-caution-fg` |
| `text-[9px]` to `text-[13px]`, `text-xs` | `text-caption` (14px) minimum |
| Customer `--stone-400` text | `text-content-muted` |
| **Undefined today:** `gold`, `gold-light`, `amber-dark`, `cream-300`, `border-border` | Decide per use: `border-line-control` or `-subtle`. `gold` has no semantic role; ask the owner or remove |

### 4.9 Checker results and limits

| Check | Result |
|---|---|
| Provenance: 44 primitives vs Tailwind v3.4.17 | all equal |
| Contrast, field theme | 60 pairs pass; tightest `action-primary-fg` on `action-primary-bg` at 5.48 (min 4.5) |
| Contrast, console-dark | 60 pairs pass; tightest `line-control` on `surface-raised` at 3.65 (min 3) |
| Rules | target 48, gap 8, no size below 14px, Telugu line-height floor, zero tracking, stack contains the Telugu font |
| Total | **368 passed, 0 failed** (370 with `--check`) |
| Tailwind 4.3.5 compile | all tested utilities generated; dark override present |
| ESLint (repo `.eslintrc.json`) | the script passes; the same config rejects `Math.random()` in a control file |

**Mutation tests (the checker must fail when it should):** restoring today's primary-button colour fails at **2.54:1**; restoring today's Telugu label colour fails at **2.43:1** (both reproduce the live-code figures); corrupting one primitive hex fails provenance; a 12px caption, 40px target and 1.2 Telugu line-height each fail; an unresolved alias fails; a hand-edited generated CSS file fails `--check`.

**What it does not check:** colour-vision-deficiency distinguishability of the data-viz palette [U], real Telugu rendering on device, APCA contrast (WCAG 2.x formula only), and the provenance check needs `tailwindcss@3` installed (`TW3_ROOT`), otherwise it skips that one group and runs 324 checks.

---

## 5. Component inventory and states

### 5.1 Universal state model

Every interactive component declares which of these apply, and the dev-only gallery renders each. **"Same as above" is not allowed** (the repo's own state-matrix rule).

| State | Visual change | Accessibility | Notes |
|---|---|---|---|
| Default | Resting | Name, role, value exposed | |
| Hover | Pointer only, inside `@media (hover: hover)` | none | Never the sole cue |
| Focus-visible | 3px `line-focus` ring, 2px offset | Never removed, never obscured by sticky bars | WCAG 2.4.7 and 2.4.11 |
| Pressed | Darker fill (`-active`), no layout shift | none | Must show within 100ms |
| Disabled | Reduced emphasis plus a text reason | `aria-disabled`, still focusable if a reason is shown | Exempt from contrast |
| Loading | Spinner inside control, width preserved | `aria-busy=true` | Blocks double submit |
| Selected / checked | Shape change plus colour | `aria-selected` / `aria-checked` | Never colour only |
| Error | Icon, message, `line` and `feedback-danger` colours | `aria-invalid`, message linked by `aria-describedby` | Error text is persistent, never a timed toast |
| Success | Icon and word | `role=status` | |
| Read-only | Plain text appearance | `aria-readonly` | |
| Empty | Illustration-free message plus one action | | Never a blank screen |
| Offline / queued | Clock icon plus "saved, will send" | `role=status` | Reuses existing offline hooks |
| Stale | Timestamp plus refresh action | | For weather, prices |
| Permission blocked | Rationale plus open-settings action | | See section 6 |
| Text stress | Long Telugu strings wrap; 200% font scale; no clipped conjuncts | | Gallery includes a 3x-length string |

**Asynchronous surfaces** extend the repo's existing template (initial load, refresh, success, empty, network error, auth error, server error) with: **cached-while-offline, stale, queued, partial, permission-denied**. **Forms** extend the existing form template (idle, validating, submitting, success, validation error, auth error, server error, network error) with: **draft saved, queued offline, duplicate-submit protection (idempotent), confirmation with receipt**. **Role visibility** keeps the existing matrix and rule: a hidden element is *not rendered*, which is the repo's fix for the recurring "ghost UI" bug.

### 5.2 Primitives (Tier A)

| Component | Exists today | Required behaviour beyond the universal states |
|---|---|---|
| Button | Native yes; Customer ad hoc CSS | Variants primary, secondary, danger, caution, ghost. Heights 48 (md), 56 (lg), 64 (critical). Label always visible; icon optional. Loading keeps width. Native sizes `sm` 10px and `md` 12px text are retired |
| IconButton | partly | 48px hit area, translated `aria-label`, never relies on a tooltip |
| Link | no | Underlined, `content-link`, 48px touch padding in lists |
| TextField | no shared | Visible label (never placeholder-only), helper, error with icon, `inputmode`, `autocomplete`, clear action. Min height 48 |
| CurrencyField | no | ₹ prefix, `inputmode=decimal`, Indian grouping (12,34,567), large digits, amount read-back |
| PhoneField | no | +91, 10 digits, validation message in the active language |
| OtpField | partly in AuthScreen | Six cells, `autocomplete=one-time-code`, paste, resend timer, attempts left, lockout message |
| Select / Picker | no | Native select for few options; bottom sheet above about six |
| Checkbox, Radio, Switch | no | 48px hit area including the label; state change is shape plus colour |
| QuantityStepper | Customer ad hoc | 48px buttons, large number, min and max feedback |
| SearchField | no | Clear button, recent items, offline note |
| Chip / FilterPill | no | Selected state is shape plus colour |
| Badge / StatusPill | Native `Badge` | Icon plus word; never colour only; 14px minimum text |
| Card | Native, Customer | Static and interactive variants; interactive has pressed and focus states |
| ListItem | no | Leading icon, title, meta, trailing action; 56px minimum row |
| Skeleton, Spinner, ProgressBar | no | Determinate bar for uploads; text alternative for each |
| Tabs / SegmentedControl | no | Roving focus on web; 48px |
| Image | no | Fixed aspect ratio, placeholder, error with retry, `alt` required |
| Tooltip | no | Desktop console only; never the only carrier of information on touch |

### 5.3 Navigation and surfaces (Tier B)

| Component | Exists today | Notes |
|---|---|---|
| AppHeader | Native | Title, back, trailing action; respects top safe area |
| BottomNav | Native | Maximum five items; **visible label required**, translated; hero camera gets a label; active state is icon, label and indicator |
| NavRail and Sidebar | no | Medium width and up; console |
| PageShell | `.phone-shell` | Replaced by a width-class container (section 6) |
| Modal / ConfirmDialog | Native, Radix | Keep. Money variant adds amount read-back and a 64px confirm target |
| BottomSheet | no | Non-destructive choices and details on compact widths |
| Toast / Snackbar | os-gateway only | Section 8 |
| Banner | no | Persistent system state: offline, maintenance, stale data |
| InlineAlert | no | In-flow, tied to a field or section |
| EmptyState, ErrorState | no | One message, one action, no raw error text |
| PermissionRationale | no | Section 6 |
| OfflineIndicator and SyncStatus | partly via hooks | Fed by existing `useNetworkSync` and `useConnectionQuality` |
| LanguageSwitcher | Native selector | Always reachable, shows each language in its own script |
| DataTable and Pagination | os-gateway | Console only; card list on compact widths |

### 5.4 Domain components (Tier C)

| Component | Exists today | Notes |
|---|---|---|
| MoneyAmount | no | The single place that formats ₹, grouping, sign colour, size and the audio read-out. All money in every app uses it |
| OrderStatus / EscrowTimeline | Customer `TrustPanel`, `OrdersTab` | Icon, word and time per step; pending, held, released, disputed, failed |
| ProductCard, CartLine, CheckoutSummary | Customer | Price in `money-*`; total repeated at the confirm button |
| DisputeFlow | Customer `DisputeModal` | Stepwise, reversible until final confirm |
| LedgerRow | Native Khatabook | Date, party, signed amount |
| AIResultCard, ConfidenceBand, RemedyCard | Native `ResultPanel`, `RemedyScreen` | Section 9 |
| CropViewfinder | Native `Viewfinder` | Capture guidance, blur and low-light detection |
| VoiceMic | Native `FloatingMic` | Enhancement only; always paired with a typed path |
| WeatherCard | Native `MausamScreen` | Decision-first (section 9) |
| ConsentNotice | no | Section 7 |
| ChartCard | os-gateway | Section 9 |
| MapView, FarmPlotCard | no (a schematic farm map exists in the storefront) | Plot mapping deferred (section 9) |

### 5.5 Applicability matrix for the core set

● applies, ○ not applicable.

| Component | Hover | Focus | Pressed | Disabled | Loading | Selected | Error | Success | Read-only | Empty | Offline |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Button | ● | ● | ● | ● | ● | ○ | ○ | ● | ○ | ○ | ● |
| TextField | ● | ● | ○ | ● | ○ | ○ | ● | ● | ● | ○ | ● |
| Checkbox / Radio / Switch | ● | ● | ● | ● | ○ | ● | ● | ○ | ● | ○ | ○ |
| Card (interactive) | ● | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | ● |
| ListItem | ● | ● | ● | ● | ● | ● | ○ | ○ | ○ | ○ | ● |
| BottomNav item | ○ | ● | ● | ○ | ○ | ● | ○ | ○ | ○ | ○ | ● |
| Modal / Sheet | ○ | ● | ○ | ○ | ● | ○ | ● | ● | ○ | ○ | ● |
| Toast / Banner | ○ | ● | ○ | ○ | ○ | ○ | ● | ● | ○ | ○ | ● |
| MoneyAmount | ○ | ○ | ○ | ○ | ● | ○ | ● | ● | ● | ● | ● |

The gallery generates its states from this table, so a missing state is a failing test, not a review comment.

---

## 6. Web and Android adaptation rules

One design language, platform-correct behaviour. The Native app is a Capacitor WebView, so "Android" means web content inside a native shell, and the rules below are about where the shell, not the CSS, decides behaviour.

| Concern | Rule | Status |
|---|---|---|
| **Width classes** | Use Android's official window size classes as the breakpoints: compact under 600, medium 600 to 839, expanded 840 and up (large from 1200 and extra-large from 1600 exist for desktop). Tokens `breakpoint-medium` 600 and `breakpoint-expanded` 840. Window size depends on available window, not device type, and can change when a device folds or enters multi-window | [E] official |
| **Layout container** | Replace `.phone-shell { max-width: 480px }`. Compact: full-bleed with 16px padding. Medium: centred column or list-detail. Expanded: two-pane. Console: 1280px max | [P] |
| **Navigation by width** | Compact: bottom nav. Medium and up: navigation rail. Console expanded: persistent sidebar | [P] |
| **Modal by width** | Compact: bottom sheet for choices, centred dialog for confirmations. Wider: centred dialog | [P] |
| **Tables** | Console: table. Compact: card list | [P] |
| **Edge-to-edge and safe areas** | The app targets SDK 36 and the code has no `viewport-fit=cover` or `env(safe-area-inset-*)`. Add both and pad the header, bottom nav and bottom sheets. **Verify on an Android 15 or 16 device**; whether insets are already applied by the shell is not established | [E] gap, [U] effect |
| **Hardware and gesture back** | Today only `appStateChange` is handled, so back exits the app. Add a small navigation stack: back closes a sheet, then pops a screen, then at the root shows a "press back again to exit" snackbar. The repo's own competitor note flagged exit-on-back as a critical flaw | [E] gap, [P] fix |
| **Permissions** | Camera, microphone, location and (future) notifications each use `PermissionRationale`: a Telugu explanation with icon and one button, requested **in context**, never at launch. On denial, explain what is lost and offer open-settings. Android 13+ notifications are off by default, and denial blocks all channels | [E] official |
| **Manifest features** | `uses-feature` marks camera and GPS as `required=true`, which can exclude devices without them from store listings. Confirm that is intended | [E] manifest, consequence [U] |
| **Input** | Touch-first. Hover only inside `@media (hover: hover)`. Console adds keyboard shortcuts. Use `inputmode`, `autocomplete`, and make sure the focused field scrolls above the keyboard | [P] |
| **Type scaling** | rem units everywhere; test 100%, 150%, 200% | [P] |
| **Offline** | The shell already has network hooks and a vault. Every screen shows SyncStatus; every write has a queued state. Customer should degrade gracefully when offline | [P] |
| **Performance budgets** | No backdrop blur or animated shadows; lazy images; self-hosted fonts; set budgets in section 11 once baselines are measured | [P], baseline [U] |
| **Density** | Field: 48px targets, no compact mode. Console: pointer density allowed (32px rows) but only on desktop-class widths, never on a touch-first layout | [P] |
| **Dark mode** | Farmer apps light-only. The customer storefront and console support dark (section 14) | [P] |
| **System bars and splash** | Status bar uses `surface-canvas`; splash uses brand mark on canvas | [P] |

---

## 7. Accessibility, multilingual and rural-user standards

### 7.1 Conformance targets

| Level | Standard |
|---|---|
| **Floor, all apps** | WCAG 2.2 AA |
| **Targets for field apps** | AAA contrast (7:1) for body text and money; 48px touch targets (exceeds the AAA 44px criterion) |
| **Criteria that need explicit design decisions** | 1.4.3 and 1.4.11 contrast; 1.4.4 resize and 1.4.10 reflow; 1.4.12 text spacing (no fixed-height text containers, which Telugu conjuncts will clip); 2.4.7 and 2.4.11 focus visible and not obscured (sticky headers and bottom nav must not cover the focused field); 2.5.8 target size; 3.1.1 and 3.1.2 language of page and of parts; 3.3.1 to 3.3.3 error identification and suggestion; 4.1.3 status messages |

**Current `lang` handling.** All three shells set `<html lang="en">`. Native updates `document.documentElement.lang` when the language changes (`App.tsx`), which is correct. Customer never changes it. Telugu fragments inside English pages need their own `lang="te"` so TalkBack and font selection pick the right engine. [E]

**Screen reader and focus rules.** Move focus to the page heading on each screen change; trap focus in dialogs (Radix already does, E16); link every error to its field with `aria-describedby`; use `role=status` for polite updates and `role=alert` only for critical ones; every image has meaningful `alt` (crop photos describe the subject, not "photo"); never disable pinch zoom (the viewport meta today is fine). [P]

### 7.2 Multilingual architecture

**What exists.** Native uses `i18next` and `react-i18next` with Telugu, Hindi and English **shell** strings (about 57 lines each in `i18n/index.ts`), a language selector, and a Supabase-backed loader (`supabase-backend.ts`). Customer has **no i18n library**. Two plan documents exist (`docs/i18n/I18N-9-customer-i18n.md`, 404 lines, and `I18N-21-storefront-i18n.md`, 532 lines); I did not review them in depth. The September debate noted that Telugu coverage was shell strings only; the file has grown but still holds shell strings. [E]

**Standards [P]**

- **Key-based strings only.** No concatenated sentences, no strings in components, no emoji standing in for words.
- **Format through one module.** Money through `MoneyAmount`; dates and numbers through `Intl` with `te-IN` and `en-IN`. Whether the Android WebView's `Intl` supports `te-IN` fully is [U]: test it, with a fallback formatter if it does not.
- **Language control:** always reachable, each language shown in its own script (తెలుగు, हिन्दी, English), persisted, fallback chain Telugu to English, and a visible marker when a string falls back.
- **Authoring:** Telugu copy is written or reviewed by a native speaker, backed by a small glossary for agricultural and financial terms (escrow, dispute, payout, mandi) so one concept always has one word.
- **Labels worth testing.** The nav labels "Mausam", "Chaupal" and "Khatabook" are Hindi or Urdu-origin words. Whether Telugu-speaking farmers read them naturally is [U] and belongs in the formative session.
- **Text stress test.** The gallery renders every component with a string three times as long and at 200% font scale.
- **Land and quantity units** (acres, cents, kilograms, quintals) follow what farmers actually use. That is an owner and field question, [U].

**Consent and notice language (legal weight).** The DPDP Act 2023 requires the notice (s.5(3)) and every request for consent (s.6(3)) to be accessible, at the person's option, in English or any language in the Eighth Schedule, in clear and plain language; Telugu is on that list. The Act also puts the burden of proving valid notice and consent on the data fiduciary (s.6(10)). Design consequences: a language switcher **inside** the consent screen, a consent record that stores the **language and notice version shown**, and plain-language copy reviewed in each supported language. Rule 9 (a published contact for privacy questions) takes effect 13 May 2027 per secondary sources. This is design guidance, not legal advice; the owner's adviser should review. [E for the statutory text via the Act and secondary commentary; U for how the Board will treat on-request-only language access]

### 7.3 Rural-user experience standards

These come from the repo's own rural-UX turn plus the evidence above. Measurable targets are proposals to be confirmed in the formative session.

| Standard | Requirement | Measure [P] |
|---|---|---|
| One primary action per screen | A single filled button; everything else secondary | Gallery lint: at most one `primary` per screen |
| Short core tasks | Check a crop, list produce, see money in three steps or fewer | Counted per flow in tests |
| Plain, short copy | Instructions of about 8 words; the number or name first | Copy review checklist |
| **Triple coding for critical information** | Icon plus word plus optional audio read-out. Money events also show the amount read back | Every `MoneyAmount` and status has all three |
| **Voice is an enhancement** | The mic never auto-starts, shows a clear listening state, and every task works with taps. Telugu recognition quality in noise on low-end phones is unvalidated in this repo | Task completion with voice disabled equals completion with it enabled |
| Audio read-out | Offer it only if a Telugu text-to-speech voice is available on the device; otherwise hide the control rather than fail. Availability across devices is [U] | Device matrix test |
| **Helper mode** | A literate family member may operate the app for the farmer. Screens that move money state who is acting and address the farmer ("Confirm ₹450 to Ramu") | Raised as a follow-up by the repo's rural-UX turn; no design yet |
| Never lose input | Drafts are saved locally; every write has a queued state | Offline form test |
| Honest progress | No fake progress bars; "saved, will send when online" beats a spinner | Offline scenario test |
| No time pressure | No auto-advancing carousels, no timed forms, errors never auto-dismiss | Gallery lint |
| Thumb zone | Primary actions in the lower 40% of the screen (the existing nav comment already states this) | Layout review |
| Errors never blame | What happened, what to do next, in the user's language; a small reference code for support | Copy checklist |
| Low-end hardware | Works at minSdk 24; no blur, no animated shadows; fonts self-hosted | Device test and budgets (section 11) |

**Formative research gate (D-0).** The rural-UX turn argued that research must precede wireframes; the skeptic costed it. I side with the advocate on *wireframes and icon sets* and with the proposer on *no-regret fixes*. Run paper storyboards and about five farmers **before** freezing icons and money flows, as a learning exercise, not statistics. Suggested pass thresholds: at least 80% unaided correct on each money and status icon (otherwise pair it with a word or replace it), and unaided completion of the three core tasks on a real low-end phone. [P]

---

## 8. Notification and feedback design architecture

### 8.1 What exists

Native and Customer have **no** toast, snackbar or banner. os-gateway uses `react-hot-toast`. Native has no push plugin and the manifest does not declare `POST_NOTIFICATIONS`. A server-side `fcm_tokens` migration exists. The `sms-fallback.ts` module is not a notification path (E13). The only real feedback patterns today are inline messages, modals, and the offline hooks. [E]

### 8.2 Channel taxonomy

| # | Channel | Purpose | Persistence | Accessibility role |
|---|---|---|---|---|
| 1 | Inline field message | Validation | Until fixed | `aria-invalid`, `aria-describedby` |
| 2 | InlineAlert | Section-level state | Until resolved | `role=status` or `alert` |
| 3 | Toast / snackbar | Transient confirmation, Undo | Auto-dismiss, never for errors or money | `role=status` |
| 4 | Banner | Persistent system state: offline, stale, maintenance | While true | `role=status` |
| 5 | Dialog | Blocking decision | Until decided | `role=dialog`, focus trap |
| 6 | In-context status | Order, sync, escrow step | Permanent record | Text, not colour |
| 7 | In-app inbox | History and unread count | Until read, then archived | List semantics |
| 8 | Push | Background alert | Delivered best-effort | OS-managed |
| 9 | Server SMS or other | Fallback for critical events | Carrier-dependent | n/a; **not built today** |
| 10 | Audio read-out | Amount confirmation, alerts | One-shot | Respects mute |

### 8.3 Severity model

| Severity | Tokens | Role | Behaviour |
|---|---|---|---|
| Info | `feedback-info-*` | `status` | Dismissible, optional |
| Success | `feedback-success-*` | `status` | Auto-dismiss only for low-stakes; money success is a full confirmation screen |
| Warning | `feedback-warning-*` | `status` | Stays until acted on or dismissed |
| Critical / error | `feedback-danger-*` | `alert` | Persistent, specific, actionable, never auto-dismissed |

Every message carries an icon, a word and a colour; colour is never the only cue (section 4.2 rule 3).

### 8.4 Rules

1. **Errors are persistent.** They are not toasts. They say what happened and what to do, in the active language, with no HTTP codes or exception text (this repo's own matrix already forbids showing "401" or "ECONNREFUSED"). A short reference code may appear for support. [P]
2. **Money is never a toast.** Payment, payout, escrow and dispute results use a full confirmation view with a receipt and the states *pending, confirmed, failed*. [P]
3. **Undo beats confirm** for reversible actions: a snackbar with Undo for about six seconds. Irreversible actions get a confirm dialog with a 64px confirm target and amount read-back.
4. **One transient message visible at a time;** queue the rest and deduplicate identical ones. Auto-dismiss needs enough reading time and a pause-on-focus, in line with WCAG 2.2.1.
5. **Offline is a state, not an error.** One banner ("No connection. Your work is saved.") replaces a stream of per-request failures.
6. **Information needed later goes in-context or the inbox,** never only in a toast.
7. **All copy is keyed and localized;** amounts come from `MoneyAmount`.

### 8.5 Component choice

Use one accessible primitive for transient messages in the apps. Native already depends on Radix Dialog, so `@radix-ui/react-toast` is the natural fit; a roughly 60-line custom primitive is the alternative. The console can keep `react-hot-toast` to avoid churn. **Pick whichever adds under about 5 KB gzipped**, a gate to be measured (not yet measured). Any new dependency follows AGENTS.md section 9 (freshness, licence, audit; record choice, pinned version, reason and rejected options). [P]

### 8.6 Android push architecture [P, platform facts verified]

- **Permission.** Android 13 and above treats `POST_NOTIFICATIONS` as a runtime permission and notifications are **off by default**; if the user denies, **all channels are blocked**. Apps that target Android 13 or higher control when the dialog appears, and Android's guidance is to ask **in context**, after the person has used the app, for example after placing an order. Check `areNotificationsEnabled()` before sending. The manifest today does not declare the permission. [E, official documentation]
- **Plugin.** The official `@capacitor/push-notifications` has a version for Capacitor 8 (`8.1.3`, MIT). [E, npm] AGENTS.md section 9 records that Notifee was archived 2026-04-07: run the freshness gate again before adopting.
- **Channels** (required by the platform from API 26): `money` (high), `orders` (default), `weather_alerts` (high for severe, otherwise default), `advice` (default; AI results and advisories), `community` (low), `system` (low). Money is the only channel allowed to interrupt at night. [P]
- **Payloads:** localized on the server by the user's language; carry a deep link to the exact screen; carry an idempotency ID; use a collapse key for repeating weather updates. [P]
- **The inbox is the record, push is a convenience.** Every push creates an inbox item. No money event may depend on push delivery. [P]
- **Preference centre:** per-channel switches in Telugu, quiet hours, a daily cap for weather and advice. Transactional messages and promotional messages are separate consents (legal review [U]). [P]
- **Permission states:** not asked, rationale shown, granted, denied, blocked. The UI differs for each and "blocked" offers open-settings. [P]
- **Cost:** Firebase Cloud Messaging is understood to be free, but I did not verify its current terms in this session. Confirm before committing. [U]

**Decision D4.** Push is a feature with a server path, a plugin, a manifest change, copy in Telugu and a consent design. If it is not a near-term priority, ship the **in-app** pieces first (banner, inbox, status) because they need no permission.

### 8.7 Money-event delivery policy [P]

The source of truth is the in-app status. Push is best-effort. An **SMS fallback is not available today**: the earlier debate treated `sms-fallback.ts` as one, but it only asks the farmer to share a payload through the OS share sheet. If critical money events must reach farmers without data, an actual server-sent SMS path (with consent and cost) has to be designed; that needs a business decision and is outside this document.

---

## 9. AI, agricultural analytics, maps and data visualization

### 9.1 What exists

Native has `ResultPanel`, `RemedyScreen`, `SecondaryInspection`, `DiagnosticHUD`, `WisdomEncyclopedia` and a `Viewfinder`. In the code I inspected: **confidence is shown as a raw percentage**, once at **10px in white at 30% opacity** (`ResultPanel.tsx`) and once as "Confidence: N%" on the remedy screen; **no AI label, disclaimer or expert-escalation copy** exists in the Native components (the storefront does show an AI disclaimer, section 14); and the **remedy data, including active compound and dosage, comes only from `mock-data.ts`**, with no production source found. Whether the model's confidence is calibrated is [U]. I did not evaluate the model. [E]

### 9.2 AI result card (`AIResultCard`) [P]

| Element | Standard |
|---|---|
| Label | A visible "AI suggestion" marker in Telugu and English. The system does not speak as a person |
| Finding | One plain sentence plus an icon |
| **Confidence** | Show **High / Medium / Low** as a word, an icon and a bar shape. Show a percentage only if the model is calibrated and the figure was validated with users; an uncalibrated 87% invites false trust |
| Evidence | The photo with the region of interest where available; number of photos used |
| Next step | One to three actions, large, in order |
| **Safety for inputs** | Chemical names, doses and spray schedules must come from a **curated, sourced list**, never from free-form generation, and must show the source and a "check the product label" line. Offer "Ask an expert". The existing remedy screen presents a dose and schedule, so this applies directly |
| Provenance | Model or version, date, location used |
| Feedback | Two large icon buttons (helpful / not helpful) plus an optional voice note; stored with the result |
| History | Saved and readable offline |

**States:** capture guidance; blur and low-light detected before upload; uploading (queued if offline); analysing (honest wait, no fake percentage); result high; result medium; **result low or inconclusive** (ask for another photo, with a picture of what a good photo looks like); unsupported crop; model unavailable or timed out; cached result while offline; conflicting results; user override. Every state has Telugu copy and audio where available.

### 9.3 Agricultural analytics (weather, advisories) [P]

- **Decision first, data second.** Lead with the action ("Do not spray today. Rain expected 4 to 6 pm"), then show the supporting figures. Thresholds that trigger advice come from agronomists, not designers [U].
- Always show **source and freshness** (a timestamp and a refresh action) because stale weather is a safety risk. This uses the `Stale` state.
- Use local time, Telugu day and month names, and units farmers use (°C, mm, km/h).
- Severity uses `feedback-*` tokens with icon and word.
- Cache the last good reading for offline use and label it as cached.

### 9.4 Data visualization

| Context | Standard |
|---|---|
| **Farmer apps** | At most one small trend (a bar or sparkline) and always a one-sentence summary above it. No legends, no tooltips as the sole carrier of meaning |
| **Console** | `recharts` is already in os-gateway. Drive colours from `dataviz-cat-1` to `cat-6` (all at least 5.02:1 on the raised surface) |
| Series | Six at most. Direct labels in preference to legends. No dual axes. Bars start at zero. Units in the title. Thresholds annotated |
| Numbers | `tabular-nums`, Indian grouping, consistent decimals |
| **Not colour alone** | Use markers, dash patterns or labels as well. The palette has **not** been checked for colour-vision-deficiency separation, so this is a rule, not an assurance [U] |
| Sequential scales | Water uses the blue ramp and vegetation the emerald ramp, light to dark, never a rainbow |
| Alternative access | A data-table view for every chart; keyboard and ARIA support where the library provides it (to verify) |
| States | Loading, empty, error, stale and partial data for every chart |
| Motion | No draw-in animation under reduced motion |

### 9.5 Maps

**Status.** No basemap or tile code exists; a schematic farm-map panel does (section 14). The GPS roadmap defers plot-mapping UI to Phase 3+ and records what is already built: geolocation capture, geometry utilities, point-in-polygon, signed GPS and a wake lock. [E]

**Constraints that decide the approach**

- **Do not use OpenStreetMap's public tile server in a distributed app.** Its policy forbids heavy use, giving "distributing an app that uses tiles from openstreetmap.org" as the example, unless the Operations Working Group grants permission; commercial or high-volume apps are told to run their own tile server or use a third party. [E: official policy as quoted by OSM community sources]
- **"No additional expenditure" excludes paid map providers.**

| Option | Assessment |
|---|---|
| **A. No basemap in v1** | Draw the plot polygon on a neutral canvas with a scale bar, area, a GPS-accuracy ring and optional landmark points. **Recommended first**: it needs no tiles, works offline, and fits the unmet need (boundary and area, not navigation) [P] |
| B. Self-hosted vector tiles with an open-source renderer such as MapLibre | Plausibly $0 in licences, but hosting, bandwidth and data licence (ODbL attribution) must be verified before adoption [U] |
| C. Paid provider | Excluded by the spend constraint |

**Standards when built [P]:** locating, low-accuracy, denied and no-signal states; an accuracy ring so users know how far to trust a fix; a perimeter-walk flow with clear progress; **location is personal data** (show coarse location to buyers, precise only to the owner and verifier, with consent); the map is **never the only access**, so every plot also appears in a list with text; 48px targets; polygons distinguished by line style as well as colour; offline caching with a stated limit.

**Complexity warning.** Do not build plot-mapping UI until plot registration is funded; the roadmap already says it is not needed for the current launch.

---

## 10. Incremental implementation strategy

**Principles.** Each phase ships on its own, ends with a measurable gate, is additive, and can be reverted with `git revert`. Licences cost $0. The real costs are engineer time, owner review, Telugu copy review, device testing and a small farmer session. **Effort figures are low-confidence estimates** for one engineer plus owner review; the September 24 to 32 agent-hour estimate was fairly challenged as optimistic, and mine carries the same uncertainty. Work orders and risk tiers follow `docs/ai-debate/ENGINEERING-OPERATING-DISCIPLINE.md`; most phases here are T2, and any phase touching money surfaces (P5) is T4. [P]

| Phase | Work | Estimate [P] | Exit gate |
|---|---|---|---|
| **P0 No-regret fixes** (no research needed) | 1. Bundle Noto Sans Telugu (400 and 700) in Native and add to Customer; set `lang="te"` on Telugu fragments. 2. Fix failing colours per D1 (primary and danger buttons, Telugu labels, Customer stone-400 text, amber button). 3. Define or remove the five undefined colour utilities. 4. Raise minimum text to 14px; retire the 10px and 12px button sizes. 5. Translate bottom-nav labels and aria-labels; label the hero camera. 6. Hardware back handling with exit confirmation. 7. Add `viewport-fit=cover` and safe-area padding (verify on device). 8. Global reduced-motion rule; remove `transition: all`. 9. Make the 10px, 30%-opacity confidence text legible | 2 to 4 days | G1 (once P1 lands), G5, G6; contrast of the touched pairs at or above 4.5:1; Telugu renders on one low-end phone |
| **P1 Token package** | Move tokens to `packages/design-tokens` (or keep `docs/design/tokens`), run the checker in CI; migrate Native first, then Customer, with the section 4.8 map | 2 to 3 days | G1, G2; one token change propagates to both apps (proof of concept) |
| **P2 Formative research (D-0)** | Paper storyboards and about five farmers for icons, money flows and nav labels. Runs in parallel with P0 and P1 | about 1 week calendar, recruitment [U] | G15 |
| **P3 Shared primitives** | Extract Button, Modal, Badge, Card, AppHeader, BottomNav from Native; add TextField, CurrencyField, OtpField, Banner, Toast, EmptyState, ErrorState; build the gallery route | 1 to 2 weeks | G3, G4, G7, G9 |
| **P4 Feedback system** | In-app banner, toast, inbox, `PermissionRationale`, `SyncStatus`, localized copy keys. Push deferred unless D4 | about 1 week | G11, G12 |
| **P5 Money and AI domain** | `MoneyAmount`, money confirm dialog, `EscrowTimeline`, `AIResultCard` with confidence bands and the input-safety rule. Needs the business decisions on payouts and a decision on the remedy data source | 1 to 2 weeks after the decisions | G8, G15; domain review |
| **P6 Console theme and charts** | Wire the dark theme into os-gateway; chart wrapper using `dataviz-cat-*`; table density | about 1 week | G3, G10 |
| **P7 Push** (only if D4) | Plugin, manifest permission, channels, localized payloads, inbox mirror, preference centre | 1 to 2 weeks | G13, G14 |
| **P8 Maps** | Deferred to the roadmap's Phase 3+. Start with option A (no basemap) | n/a | n/a |

**Critical path:** P0, then P1, then P3. P2 informs P3 and P5. **If time is short, cut P6, P7 and P8 first.** Never cut the Telugu font, the contrast fixes or the token check.

**Rollback.** Every phase is additive files plus class renames. Reverting the migration commits restores the previous styling; removing the token package reverts the shared layer.

---

## 11. Professional acceptance gates

The gates mostly reuse tools the repo already has. Pass thresholds are proposals; baselines are noted where I measured them.

| ID | Gate | Tool | Threshold | When | Status today |
|---|---|---|---|---|---|
| G1 | Token integrity | `scripts/design/check-tokens.mjs --check` | 0 failures | every PR | in this PR, passing; not yet wired into CI |
| G2 | No raw values in components | grep or ESLint rule | 0 hex colours, palette steps or `text-[Npx]` | every PR | new, small |
| G3 | Automated accessibility | `@axe-core/playwright` with WCAG 2.2 AA rules including `target-size` | 0 serious or critical on the gallery and key flows | every PR | axe exists in os-gateway only; not in Native or Customer dependency lists |
| G4 | Touch target 48px | Playwright script reading bounding boxes at a 360 by 800 viewport | every interactive element at least 48px (inline text links excepted and listed) | every PR | new, about 40 lines |
| G5 | Minimum text | Playwright computed-style scan | no visible text under 14px | every PR | **fails today**: 179 arbitrary 9 to 13px usages in Native, 145 8 to 11px in the storefront |
| G6 | Telugu rendering | Playwright: font check for a Telugu glyph, screenshot of a Telugu fixture, computed line-height at least 1.5 on `:lang(te)` | pass | every PR | **fails today**: font not bundled |
| G7 | State coverage | Gallery manifest compared with the section 5.5 matrix | every required state rendered and snapshotted | every PR | new |
| G8 | i18n coverage | script counting keys with Telugu text | at least 95% of money-flow keys; others not below baseline | every PR | baseline unmeasured |
| G9 | Reduced motion | Playwright `reducedMotion: reduce` | no running animation on the gallery | every PR | new |
| G10 | Performance budget | Lighthouse CI (config exists in os-gateway) plus a bundle-size check | budgets set from a measured baseline; the two Telugu weights at most about 80 KB | every PR | partial; baselines unmeasured |
| G11 | Offline scenarios | Playwright offline mode | submissions queue, banner shows, nothing is lost, no raw error | every PR | new |
| G12 | No raw errors | Simulated 401, 500 and network failure | every failure shows a localized message and none shows a status code or exception text | every PR | new |
| G13 | Back behaviour | Real device or emulator | back closes a sheet, pops a screen, then asks before exit | every release | **fails today** (no handler) |
| G14 | Device matrix and TalkBack | Manual: one low-end Android, one Android 13+, one Android 15 or 16 | three core flows pass with TalkBack; notification permission flow; edge-to-edge insets correct | every release | not run |
| G15 | Formative sessions | About five farmers | at least 80% unaided on each money and status icon; three core tasks completed unaided on a real low-end phone | before P3 and P5 freeze | not run |
| G16 | Copy and consent review | Native Telugu speaker; owner's legal adviser | sign-off recorded | before release | not run |
| G17 | Console hygiene | Playwright console listener | zero errors and warnings of our own on home, product, cart and login | every PR | **fails in the demo video** (section 14) |
| G18 | Overlay audit | Playwright bounding-box intersection of fixed elements with the primary CTA and nav at 360 by 800 and 412 by 915 | no overlap | every PR | **fails in the demo video** (section 14) |

**Start small.** G1, G3, G5 and G6 are enough for the first month; add the others as components migrate. **A component is done when** it uses tokens only, renders every applicable state in the gallery, passes axe, has i18n keys, survives the long-string and 200% tests, and has a catalogue entry. Per `AGENTS.md` section 8, green is a floor and not a verdict: a gate that did not run prints nothing, so each gate must fail visibly when its tool is missing.

---

## 12. Adversarial assessment

### 12.1 Challenging my own proposals

| # | Proposal or assumption | Challenge | Response |
|---|---|---|---|
| 1 | **Darken the action green (Option A)** | It dilutes the visible brand, and I presented it as nearly the only fix | **Option B is real**: dark text (stone-900) on today's emerald-500 is **6.89:1**, higher than Option A's 5.48:1, keeps the bright look, and passes all token checks with `action-primary-bg` set to emerald-500, hover emerald-400 (9.10:1) and active emerald-300 (11.47:1). Its weakness is that the bright fill against a light page is only 2.54:1, so the button's edge is faint in sunlight even though its label is strongly legible; add a 2px emerald-800 border to compensate. After the demo video I recommend B (section 14.4) |
| 2 | DTCG JSON plus a generator | Two things to maintain when the CSS could be the source | Keep the JSON only if the team values tool-neutral data. The real value is the contrast gate; if the JSON is a burden, make `tokens.css` the source and have the checker read it |
| 3 | Shared `packages/ui` | Couples Capacitor, Vite and Next release cycles; drift was already reported | Extract only primitives identical across at least two apps; one lockfile; Native then Customer; leave console components until later |
| 4 | Dark theme | May be unused by admins | The storefront is dark by default (section 14), so it is used; wire it there first |
| 5 | 48px everywhere | Lowers information density | Field only; console may use pointer density on desktop widths |
| 6 | Telugu-first for Customer | Buyers may be urban and English-literate | Decide through D2; the cost of bundling the font is small either way |
| 7 | Voice and audio features | Unvalidated in this repo | Enhancement only; do not build more until the sessions and device tests say it works |
| 8 | **Confidence bands instead of percentages** | Bands can also mislead if thresholds are arbitrary | Valid. Bands need calibration evidence (is "high" right most of the time?). Without it, the honest choice is "AI suggestion, please verify" with no confidence figure. This is a question for the model owner, not the designer |
| 9 | Push notifications | Heavy, and denial blocks everything | In-app pieces first (D4) |
| 10 | Research before wireframes | Delay and cost; the skeptic costed it | Narrow to icons, nav labels and money flows; run in parallel with P0 and P1 |
| 11 | Eighteen gates | Too many for a small team | Four first (G1, G3, G5, G6); most reuse existing tools |
| 12 | Map standards in this document | Premature | Included only so decisions are not made ad hoc; the build is deferred |
| 13 | About 60 components in the inventory | Sounds like a backlog | It is a catalogue. Build a component when a screen needs it; the lasting value is the state matrix and the names |
| 14 | Radix Toast | One more dependency | Measure against a custom primitive (section 8.5) |
| 15 | Material 48dp figure | I cited it through a secondary source | Confirm against Android's own guidance before quoting it elsewhere |

### 12.2 Where this review is weak

- **No device testing and no real-phone screens.** The video (section 14) is desktop emulation. Layout, density and visual hierarchy beyond it are unjudged.
- **Telugu glyph rendering was never viewed on a phone;** font facts are measured from the font file, not observed on a phone.
- **Customer app code was only sampled** (dependencies, CSS, component list). I did not read its components or the two i18n plan documents in depth.
- **One commit, one moment:** `5f76fe5` of 11 December. The repo moves quickly.
- **Unverified, listed for follow-up:** Firebase Cloud Messaging terms; MapLibre and tile-hosting licences; colour-vision-deficiency separation of the chart palette; `Intl` support for `te-IN` in the Android WebView; edge-to-edge behaviour on device; Android force-dark behaviour in WebView; text-to-speech voice availability.
- **Not legal advice:** the DPDP points are for the owner's adviser.
- **Effort estimates are low-confidence.**

### 12.3 What would change these recommendations

| If this turns out true | Then |
|---|---|
| Farmers read Telugu numerals more easily | Money tokens and `MoneyAmount` switch digit style |
| System-font digits render badly on low-end phones | Bundle a Latin and digits subset as well (small cost) |
| The model's confidence is calibrated | Show percentages or finer bands |
| Customer buyers are English-literate | Drop Telugu-first for Customer |
| Screens show a strong identity the code does not | Revisit D1 and the palette |
| A non-CSS consumer appears (Figma, native UI) | Add Style Dictionary then, not now |

---

## 13. Decisions, open questions and appendix

### 13.1 Decisions for the owner

| # | Decision |
|---|---|
| D1 | **Action colour:** Option A (white on emerald-700, 5.48:1) or Option B (dark text on emerald-500, 6.89:1, keeps today's look). Both pass the checker. The shipped default tokens implement A and an `option-b/` set is provided. After the demo video I recommend B (section 14.4) |
| D2 | Is Customer in scope for Telugu-first and a language switcher? |
| D3 | Run the small farmer session before freezing icons and money flows? |
| D4 | Is push a near-term priority? If not, ship in-app feedback first |
| D5 | Is `apps/triaiiag-web` (dark, blue) legacy? |
| D6 | Who owns the remedy data source (currently mock data) and the calibration of model confidence? |
| D7 | Are server-sent SMS messages for money events wanted? The existing module is not one |

### 13.2 What I would need to go further

Real-phone screenshots at 1080 by 2400 of Native's 13 screens and the Customer flows (checkout, escrow, dispute), plus any frontend architecture assessment. With those I could judge visual hierarchy, density, label length and real tap-target sizes, and I would revisit sections 2 and 5 accordingly.

### 13.3 Appendix A: running the checker

```
node scripts/design/check-tokens.mjs                      # check and regenerate
node scripts/design/check-tokens.mjs --check              # check only; fails on stale generated CSS (CI form)
node scripts/design/check-tokens.mjs --tokens docs/design/tokens/option-b/tokens.dtcg.json
TW3_ROOT=<dir with tailwindcss@3 installed> node scripts/design/check-tokens.mjs   # adds the provenance group
```

In a Tailwind 4 app: `@import "tailwindcss";` then the two generated files.

### 13.4 Appendix B: how the key numbers were produced

- Contrast: the WCAG relative-luminance formula, in `check-tokens.mjs` and a separate Python check that agreed.
- Tiny text: counted `text-[9px]` to `text-[13px]` in `apps/JayeoneOS-Native/src`.
- Undefined colours: grep for utilities against `--color-*` in the `@theme` block, then a Tailwind 4.3.5 compile showing none generated.
- Palette provenance: 12 of 12 hexes compared with `tailwindcss@3.4.17`.
- Font facts: `@fontsource/noto-sans-telugu` files measured; metrics and coverage read with `fontTools`.
- Mutation tests: five deliberate regressions, each caught, plus a stale-generated-file control.

### 13.5 Appendix C: sources

- WCAG 2.2 SC 2.5.8 Target Size (Minimum), W3C Understanding document; axe-core 4.11 `target-size` rule.
- Android: notification runtime permission (`developer.android.com`, Notification runtime permission); window size classes (`developer.android.com`, Use window size classes).
- OpenStreetMap Tile Usage Policy (`operations.osmfoundation.org/policies/tiles/`) and the OSM wiki on blocked tiles.
- Digital Personal Data Protection Act 2023, sections 5(3), 6(3) and 6(10), and Rule 9 timing per secondary commentary.
- npm: `@fontsource/noto-sans-telugu` (OFL-1.1), `@capacitor/push-notifications` 8.1.3 (MIT), `tailwindcss` 3.4.17 and 4.3.5.
- Repository: `TriAiiag/vertical-apps` at `5f76fe5`, especially `docs/ai-debate/debates/2026-09-13-frontend-design/`, `.agents/ux-state-matrix.md`, `docs/gps-feature-roadmap.md`, `docs/i18n/`, `apps/JayeoneOS-Native/src/index.css`, `components/ui/`, `i18n/index.ts`, `lib/sms-fallback.ts`, and the Android `variables.gradle` and manifest.

---

## 14. Visual evidence: the demo video (the state before recent migrations and work)

This section was added after the owner supplied `app_demo.mp4` (not stored in the repo). It is the first rendered evidence in this review, and it **corrects several statements made before it**. A summary was posted to issue #103: https://github.com/TriAiiag/vertical-apps/issues/103#issuecomment-7787986842

### 14.1 What the video is, and how I read it

- **Content:** 2 min 59 s, 1280 by 614, **silent** (audio about -91 dB, so no narration). It shows the **customer storefront** (`apps/os-gateway`, on the Vercel preview domain) in Chrome DevTools mobile emulation, **dark theme**, with the Console open.
- **Dating:** the Console warning *Invalid allowlist item (https://checkout.razorpay.com) for feature payment* was fixed in commit `ac67795` on 3 November 2026, so the recording **predates 3 November**. It also shows the black product cards and the empty Farm Map that closed issue #126 (commit `da5ed26`, 2 November) targeted, so it probably predates that as well [U]. The repo HEAD reviewed is 11 December. **Everything below is the pre-November state and must be re-checked at HEAD.**
- **Method:** frames every 6 seconds, then full-resolution crops of the key screens, then the matching source files. Contrast was first estimated from video pixels and those numbers were **discarded**: video compression and sampling boxes drifted onto the wrong elements. All contrast figures below are computed from the CSS classes.
- **Not visible:** the real device size (DevTools chrome is cropped out), real Android rendering (fonts shown are desktop fonts, so they prove nothing about phones), and any tap interaction beyond the cursor.

### 14.2 Corrections to earlier sections of this document

| Earlier statement | Correction | Source |
|---|---|---|
| Maps: none | A **schematic farm map** exists in the storefront (`live-farm-map.tsx`, `multi-plot-map.tsx`); the video shows it empty ("0 Farms Mapped"). Basemap and tile code still do not exist. The first draft had searched for map libraries, not custom components | video, code |
| No AI label or disclaimer exists | True for the **Native** components searched. The storefront product page shows a five-point *AI Disclaimer: This product was AI-scanned.* with stated limits | video |
| The field theme is light and the dark set is for the admin | The **storefront is dark by default with a theme toggle**; the separate Vite Customer app is light. The dark token set must serve the storefront, and `console-dark` should be renamed `dark` at adoption | video, code |
| Darkening the action green is nearly the only fix (D1) | **Option B is better supported**: see section 14.4 | code |

**Checked and not defects** (so nobody raises them): the cart showed a 30 rupee line under a 90 rupee subtotal, but the line total is correct arithmetic (price per kg times quantity), the cart list has its own scrollbar and the nav badge shows 2 items, so a second item is the likely explanation [U: not seen]. The "watching" counter reads **0**, computed from feed data in `farm-live-and-buy.tsx`, so it is not fabricated.

### 14.3 Findings

V means visible in the video, C means confirmed in source at HEAD. Priorities are proposals.

| # | Finding | Evidence | Fix | Pri |
|---|---|---|---|---|
| V1 | **Floating elements cover primary actions and navigation.** A blue Field Reporter button (`field-reporter-fab.tsx`, fixed bottom-24 right-6, `z-100`, mounted in the root layout), a yellow mic, a white pill with a brain icon (it cannot be told whether that is the app or a browser extension), and a second mic in the cart header. They hide the Account tab on every screen, half of the Telugu minimum-order message and the right side of the checkout button | V, C | One overlay manager, one FAB per screen in a reserved zone above the nav, below modals, hidden when a sticky CTA is present; confirm the Field Reporter is not shown to buyers | P1 |
| V2 | **Opposite primary-button treatments in one storefront.** Add to cart is white on an emerald-500 to emerald-600 gradient: **2.54:1 to 3.77:1, fails**. Checkout and the active tab are black on emerald-500: **8.28:1, passes** | C | One rule (section 14.4) | P1 |
| V3 | **Disabled means opacity 50% on the whole button.** The checkout label falls to about **2.77:1** and the reason sits in a separate message | C | Keep the label readable and state the reason on the control | P1 |
| V4 | **Tiny, low-contrast text.** 145 arbitrary 8 to 11px usages (8px: 10, 9px: 24, 10px: 100, 11px: 11) and 108 `text-xs`, against 79 at base size or larger. Disclaimer body `text-xs` neutral-500 on near-black is **4.04:1**; inactive nav labels at 10px are **4.18:1**. Both fail AA for small text | C | 14px floor; use neutral-400 (7.60:1 on the same card) | P1 |
| V5 | **All-caps, wide-tracked 11px tab labels** (`uppercase tracking-widest font-black`). Tracking breaks Telugu conjunct spacing and Telugu has no capitals | C | Tracking normal; caps only for short Latin labels | P2 |
| V6 | **"Live" styling with nothing live.** Red live dot, red LIVE FROM FARM tab and a red "0 WATCHING THIS FARM RIGHT NOW" pill while the panel says live imagery is unavailable | V | No live styling without a live source; hide zero counts | P1 |
| V7 | **Image failures and provenance.** Dozens of `404` on `/_next/image?url=https%3A%2F%2Fimages.unsplash.com...`; the UI falls back to a leaf icon and a large "Farmer photo/video coming soon" card. Product imagery comes from a third-party stock host beside "Verified farmer" claims. Whether every product image is stock is [U]. This also bears on AGENTS.md non-negotiable 1 (no fabricated content) | V (host in the console text) | Real farmer photos or a neutral illustration, labelled; reserved aspect ratio; never stock imagery implying a specific farm | P1 |
| V8 | **Console noise hides real errors:** PostHog key missing, a 347 ms `message` handler, a 52 ms forced reflow, the Permissions-Policy error (fixed 3 Nov) and the image 404 flood | V | Gate G17 | P2 |
| V9 | **Thin loading and empty states.** "Loading your account..." is an all-black screen with one gray line; Farm Map is a blank dark rectangle | V | Skeleton or retry; an empty state with a reason and an action | P2 |
| V10 | **Login:** the "BACK TO STOREFRONT" and "SECURE LOGIN" chips overlap at the top; Send OTP looks disabled with faint text | V; cause [U] | Fix layout; apply the disabled standard | P2 |
| V11 | **Chrome labels are English-only** (Home, Journal, Cart, Account, LIVE FROM FARM, TODAY'S HARVEST 3D) while the cart title and units are bilingual | V | Key-based labels throughout | P2 |

**Good patterns to keep (V):** large money digits; the bilingual cart title; Telugu units on the stepper (quarter kilo); an honest numbered AI disclaimer that states its limits; nutrition with its source (IFCT 2024); status badges with icon and word (VERIFIED, UNDER REVIEW); the quantity written into the button label ("Add 0.5 kg"). These match principles P2, P3 and P4 and should become the pattern library's reference examples.

### 14.4 Revised recommendation on decision D1

**Use a dark label on emerald-500 everywhere (Option B).** Evidence:

- The storefront checkout button and active tab **already** use black on `#10b981` (8.28:1); with the token `stone-900` it is **6.89:1**.
- B changes the fewest surfaces: Native (white on emerald-500), the Vite Customer app (white on emerald-600) and the storefront Add button.
- It keeps today's bright brand look, and on the dark storefront the emerald-500 fill is highly visible against the page.
- It passes all token checks. A ready-made set is in `docs/design/tokens/option-b/`.
- Option A (white on emerald-700, 5.48:1) remains valid if the owner prefers white labels. On a **light** page, B's bright fill has only 2.43:1 against the background, so give it a 2px emerald-800 border.

### 14.5 Standards and gates added by the video

| Standard | Rule |
|---|---|
| **Overlay registry** | At most one floating action per screen, positioned above the nav by a reserved offset (`--nav-height` plus a gap), layered **below** modals and toasts (the current FAB at `z-100` sits above both), never overlapping a primary CTA, and hidden when a sticky CTA is present. Add a `z-fab` token at 30 |
| **Disabled** | Label stays readable, the reason is stated on the control, and the whole button is never faded to 50% |
| **Media** | Reserve the aspect ratio; one consistent fallback; no 404 floods; label provenance; real farmer photos or neutral illustration |
| **Honest state** | Live styling only with a live source; hide zero counts; no claim without data behind it |
| **Type** | 14px floor and no wide tracking on Telugu (existing rules; the storefront needs them too) |

**New gates.** **G17 console hygiene** and **G18 overlay audit** (section 11). G2, G3, G5 and G6 now apply to `os-gateway` as well as Native and Customer.

**Phase impact.** P0 gains: the overlay fix (V1), one primary-button rule (V2), the disabled standard (V3) and the storefront text floor (V4). P1 migrates the storefront alongside Native and Customer.

### 14.6 How to settle what the video cannot

Re-record after the current migrations: a **real low-end Android phone at 1080 by 2400** (not desktop emulation), the same script, a clean Console, and TalkBack on for one pass. Comparing the two recordings gives a true before and after and settles real-device fonts, insets, the white pill and the overlay behaviour.

### 14.7 Repo status of this work

This document, the token files and the checker are added by one pull request as a **proposal**. Nothing in it changes app code, schema, dependencies or CI. The September design proposal remains a local file (`docs/ai-debate/debates/2026-09-13-frontend-design/ISSUE-PROPOSAL.md`); no GitHub issue was filed for it. Adoption (moving tokens to `packages/design-tokens`, wiring the checker into CI, migrating apps) is the owner's decision and follows the work-order process in `AGENTS.md`.
